// Live validation for .glitch files, via the gigglebitch API.
//
// POST {apiUrl}/dsl/validate with { dsl, seed } — public, no token —
// returns { valid, layers, errors: ["dsl:line:col: message", ...] }.
// Errors become diagnostics; warnings are advisory strings with no
// position, so they are not surfaced here. If the API is unreachable the
// diagnostics just stay empty — no error is shown for the failed check
// itself. No build step: plain CommonJS, loaded by VS Code directly.

const vscode = require("vscode");

const DEFAULT_SEED = 343;
const DEBOUNCE_MS = 400;

/**
 * Read the `gigglebitch.*` settings fresh each call, so changing
 * apiUrl / validateOnType takes effect without a reload. The
 * trailing-slash strip keeps `${apiUrl}/dsl/validate` well-formed
 * however the user typed the host.
 * @returns {{apiUrl: string, validateOnType: boolean}}
 */
function config() {
  const c = vscode.workspace.getConfiguration("gigglebitch");
  return {
    apiUrl: (c.get("apiUrl") || "https://api.casuconsulto.click").replace(/\/+$/, ""),
    validateOnType: c.get("validateOnType", true),
  };
}

// "dsl:2:7: unknown effect 'scnaline' — did you mean 'scanline'?"
// -> { line: 1, col: 6, message } (0-based). Anything that doesn't parse
// that way becomes a file-level diagnostic on line 0.
/**
 * Turn one API error string into a diagnostic (see format above).
 * The underline spans the token at the column, not one character,
 * so the squiggle points at the offending word.
 * @param {string} text - `dsl:line:col: message` (1-based), or anything.
 * @param {import("vscode").TextDocument} document
 * @returns {import("vscode").Diagnostic}
 */
function parseError(text, document) {
  const m = /^dsl:(\d+):(\d+):\s*(.*)$/.exec(text);
  if (!m) {
    return new vscode.Diagnostic(
      new vscode.Range(0, 0, 0, 0),
      text,
      vscode.DiagnosticSeverity.Error
    );
  }
  const line = Math.max(0, parseInt(m[1], 10) - 1);
  const col = Math.max(0, parseInt(m[2], 10) - 1);
  let end = col;
  if (line < document.lineCount) {
    // Underline to end of line (or the word at the column, if any).
    const lineText = document.lineAt(line).text;
    const word = /\S+/.exec(lineText.slice(col));
    end = word ? col + word[0].length : lineText.length;
  }
  return new vscode.Diagnostic(
    new vscode.Range(line, col, line, Math.max(end, col + 1)),
    m[3],
    vscode.DiagnosticSeverity.Error
  );
}

/**
 * VS Code entry point: own the "glitch" diagnostic collection and
 * validate open .glitch documents on open / change / save,
 * debounced. All disposables go into context.subscriptions so
 * deactivation cleans up; there is no other state to tear down.
 * @param {import("vscode").ExtensionContext} context
 */
function activate(context) {
  const diagnostics = vscode.languages.createDiagnosticCollection("glitch");
  context.subscriptions.push(diagnostics);

  const pending = new Map(); // uri string -> timeout handle

  async function validate(document) {
    const { apiUrl } = config();
    const text = document.getText();
    if (!text.trim()) {
      diagnostics.set(document.uri, []);
      return;
    }
    let res;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      try {
        res = await fetch(`${apiUrl}/dsl/validate`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ dsl: text, seed: DEFAULT_SEED }),
          signal: ctrl.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return; // unreachable API: leave diagnostics as they were.
    }
    if (!res.ok) return;
    let body;
    try {
      body = await res.json();
    } catch {
      return;
    }
    // The document may have changed while the request was in flight; the
    // next debounced run will re-validate. Only apply to a still-open doc.
    if (document.isClosed) return;
    diagnostics.set(
      document.uri,
      (body.errors || []).map((e) => parseError(e, document))
    );
  }

  function schedule(document) {
    if (document.languageId !== "glitch") return;
    if (!config().validateOnType) {
      diagnostics.delete(document.uri);
      return;
    }
    const key = document.uri.toString();
    clearTimeout(pending.get(key));
    pending.set(key, setTimeout(() => validate(document), DEBOUNCE_MS));
  }

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((d) => schedule(d)),
    vscode.workspace.onDidChangeTextDocument((e) => schedule(e.document)),
    vscode.workspace.onDidSaveTextDocument((d) => schedule(d)),
    vscode.workspace.onDidCloseTextDocument((d) => {
      clearTimeout(pending.get(d.uri.toString()));
      pending.delete(d.uri.toString());
      diagnostics.delete(d.uri);
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("gigglebitch")) {
        for (const d of vscode.workspace.textDocuments) schedule(d);
      }
    })
  );

  for (const d of vscode.workspace.textDocuments) schedule(d);
}

/** Nothing to do: subscriptions dispose themselves. */
function deactivate() {}

module.exports = { activate, deactivate };
