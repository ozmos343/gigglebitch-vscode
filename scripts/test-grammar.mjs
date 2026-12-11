// Tokenization smoke test for the .glitch TextMate grammar.
// Run: npm test (installs vscode-textmate + vscode-oniguruma as devDependencies).
// Loads syntaxes/glitch.tmLanguage.json via vscode-textmate + the
// oniguruma WASM build, tokenizes sample DSL, and asserts the scopes
// that matter. Run: node test-grammar.mjs [grammar-path]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pkg from "vscode-textmate";
const { Registry, parseRawGrammar } = pkg;
import onig from "vscode-oniguruma";
const { loadWASM, createOnigScanner, createOnigString } = onig;

const grammarPath =
  process.argv[2] ||
  fileURLToPath(new URL("../syntaxes/glitch.tmLanguage.json", import.meta.url));

await loadWASM(readFileSync(new URL("../node_modules/vscode-oniguruma/release/onig.wasm", import.meta.url)));
const registry = new Registry({
  onigLib: Promise.resolve({ createOnigScanner, createOnigString }),
  loadGrammar: async () => parseRawGrammar(readFileSync(grammarPath, "utf8"), grammarPath),
});
const grammar = await registry.loadGrammar("source.glitch");

const SAMPLES = [
  // cel-shading sub (spec worked example, flat form)
  "sub celshade(edge: 30%) {",
  "  layer edges mode sobel threshold $edge",
  "  layer invert",
  "  layer blur mode gaussian radius 8",
  "}",
  "celshade blend soft_light 60%",
  // paren preset
  "blur(radius: 8) normal 50%",
  "scanline bands 12",
  "mirror vertical",
  "blur(",
  "  mode: gaussian,",
  "  radius: 8",
  ")",
  // alias
  "alias softblur blur mode gaussian radius ?",
  "softblur 12",
  // values: range, fraction, percent, px, bare value, comment
  "layer channel_shift amount 0.02..0.05 blend screen 0.8",
  "layer feedback decay 1/2",
  "layer ghost_ascii dim 35%",
  "layer ascii cell 10px",
  "# a comment",
  "layer scanline bands 12 as grain",
  "use grain",
  "use preset vhs_ghost",
  "sub reqtest(edge!) {",
  "block test { layer invert }",
  "layer ascii palette dense cell 10 jitter 0.5",
];

let failures = 0;
/**
 * Assert `token` on `line` carries `scope`; count failures rather
 * than throwing, so one run reports every broken scope at once.
 */
function check(line, token, scope) {
  if (!token || !token.scopes.includes(scope)) {
    failures++;
    console.log(`FAIL  ${JSON.stringify(line)}: expected ${JSON.stringify(token?.text)} to carry ${scope}`);
    console.log(`      got: ${JSON.stringify(token)}`);
  }
}
/** First token whose text matches exactly, or undefined. */
function find(tokens, text) {
  return tokens.find((t) => t.text === text);
}

for (const line of SAMPLES) {
  const { tokens } = grammar.tokenizeLine(line, null);
  const ts = tokens.map((t) => ({
    text: line.slice(t.startIndex, t.endIndex),
    scopes: t.scopes,
  }));
  console.log(JSON.stringify(line), "=>", JSON.stringify(ts.map((t) => `${t.text}[${t.scopes.at(-1)}]`)));

  if (line.startsWith("sub celshade")) {
    check(line, find(ts, "sub"), "keyword.control.glitch");
    check(line, find(ts, "celshade"), "entity.name.function.glitch");
    check(line, find(ts, "30%"), "constant.numeric.glitch");
  }
  if (line.includes("threshold $edge")) {
    check(line, find(ts, "layer"), "keyword.control.glitch");
    check(line, find(ts, "edges"), "entity.name.function.glitch");
    check(line, find(ts, "sobel"), "constant.language.glitch");
    check(line, find(ts, "$edge"), "variable.other.glitch");
    check(line, find(ts, "threshold"), "variable.parameter.glitch");
  }
  if (line === "  layer invert") check(line, find(ts, "invert"), "entity.name.function.glitch");
  if (line === "celshade blend soft_light 60%") {
    check(line, find(ts, "blend"), "keyword.control.glitch");
    check(line, find(ts, "soft_light"), "support.constant.glitch");
    check(line, find(ts, "60%"), "constant.numeric.glitch");
  }
  if (line === "blur(radius: 8) normal 50%") {
    check(line, find(ts, "blur"), "entity.name.function.glitch");
    check(line, find(ts, "radius"), "variable.parameter.glitch");
    check(line, find(ts, "8"), "constant.numeric.glitch");
    check(line, find(ts, "normal"), "support.constant.glitch");
  }
  if (line === "mirror vertical") {
    check(line, find(ts, "mirror"), "entity.name.function.glitch");
    check(line, find(ts, "vertical"), "constant.language.glitch");
  }
  if (line.startsWith("alias softblur")) {
    check(line, find(ts, "alias"), "keyword.control.glitch");
    check(line, find(ts, "softblur"), "entity.name.function.glitch");
    check(line, find(ts, "?"), "variable.other.placeholder.glitch");
  }
  if (line.includes("0.02..0.05")) check(line, find(ts, "0.02..0.05"), "constant.numeric.glitch");
  if (line.includes("1/2")) check(line, find(ts, "1/2"), "constant.numeric.glitch");
  if (line.includes("35%")) check(line, find(ts, "35%"), "constant.numeric.glitch");
  if (line.includes("10px")) check(line, find(ts, "10px"), "constant.numeric.glitch");
  if (line.startsWith("#")) check(line, ts[0], "comment.line.number-sign.glitch");
  if (line.includes("as grain")) {
    check(line, find(ts, "as"), "keyword.control.glitch");
    check(line, find(ts, "grain"), "variable.other.reference.glitch");
  }
  if (line === "use grain") {
    check(line, find(ts, "use"), "keyword.control.glitch");
    check(line, find(ts, "grain"), "variable.other.reference.glitch");
  }
  if (line === "use preset vhs_ghost") {
    check(line, find(ts, "preset"), "keyword.control.glitch");
    check(line, find(ts, "vhs_ghost"), "variable.other.reference.glitch");
  }
  if (line.startsWith("sub reqtest")) {
    check(line, find(ts, "reqtest"), "entity.name.function.glitch");
    check(line, find(ts, "!"), "keyword.operator.glitch");
  }
  if (line.startsWith("block test")) check(line, find(ts, "block"), "invalid.deprecated.glitch");
  if (line.includes("palette dense")) {
    check(line, find(ts, "palette"), "variable.parameter.glitch");
    check(line, find(ts, "dense"), "constant.language.glitch");
  }
}

console.log(failures === 0 ? "\nALL TOKEN CHECKS PASSED" : `\n${failures} TOKEN CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
