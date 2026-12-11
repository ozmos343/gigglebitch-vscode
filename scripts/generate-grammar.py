#!/usr/bin/env python3
"""Generate syntaxes/glitch.tmLanguage.json from the gigglebitch registry.

The effect / blend / parameter / enum lists are derived from
gigglebitch-api/primitives.json (registry v2) — they are NOT hand-typed
here, so the grammar cannot drift from the parser. Re-run after the
registry changes and check the diff before committing:

    python3 scripts/generate-grammar.py [--primitives PATH]

Default primitives path is ../gigglebitch-api/primitives.json relative to
this repo root. The generator only rewrites the derived alternations; the
grammar structure (repository rules, scopes) lives in this file.
"""

import argparse
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
OUT = REPO / "syntaxes" / "glitch.tmLanguage.json"

# Keywords of the DSL itself (not registry-derived): the words that are
# structural, from specs/gigglebitch-dsl-v2.md + specs/subs-args-design.md.
# `mode` is a parameter name, not a keyword — it lives in PARAMS below.
KEYWORDS = ["layer", "sub", "alias", "use", "as", "blend", "fade", "preset"]

# `block` was removed from the DSL (spec: rename the definition to `sub`).
# It is highlighted as invalid, not as a keyword.
REMOVED = ["block"]

# Boolean literals.
BOOLS = ["true", "false"]


def alt(names):
    """One alternation, longest first so `scan` never eats `scanline`."""
    return "|".join(sorted(names, key=len, reverse=True))


def build(primitives):
    """Build the full TextMate grammar dict from a parsed registry.

    Only the word lists (effects, blends, params, enums, palettes)
    come from the registry; the rule structure and scope names are
    authored here. Returns a JSON-serialisable dict.
    """
    effects = [e["name"] for e in primitives["effects"]]
    blends = [b["name"] for b in primitives["blends"]]
    params = sorted({p["name"] for e in primitives["effects"] for p in e["params"]})
    enums = sorted(
        {v for e in primitives["effects"] for p in e["params"] for v in p.get("values", [])}
    )
    palettes = primitives["palettes"]
    # Enum values include the palette names already (ascii/ghost_ascii
    # palette params carry them), but keep the palette list explicit so a
    # palette used anywhere still highlights.
    enum_all = sorted(set(enums) | set(palettes))

    return {
        "name": "glitch",
        "scopeName": "source.glitch",
        "fileTypes": ["glitch"],
        "uuid": "5f2c9a1e-8b3d-4f6a-9c1e-7a2b3c4d5e6f",
        "patterns": [
            {"include": "#comment"},
            {"include": "#definition"},
            {"include": "#keyword"},
            {"include": "#removed"},
            {"include": "#effect"},
            {"include": "#blend"},
            {"include": "#parameter"},
            {"include": "#enum"},
            {"include": "#boolean"},
            {"include": "#number"},
            {"include": "#sigil"},
            {"include": "#punctuation"},
        ],
        "repository": {
            "comment": {
                "name": "comment.line.number-sign.glitch",
                "match": "#.*$",
            },
            "definition": {
                # `sub celshade(...)` / `alias softblur ...` — the defined
                # name gets its own scope; the keyword itself is matched
                # by #keyword when it appears elsewhere.
                "patterns": [
                    {
                        "name": "meta.definition.glitch",
                        "match": r"\b(sub|alias)\b\s+([A-Za-z_][A-Za-z0-9_-]*)",
                        "captures": {
                            "1": {"name": "keyword.control.glitch"},
                            "2": {"name": "entity.name.function.glitch"},
                        },
                    },
                    {
                        # `use <name>` / `use preset <name>` — the referenced name.
                        # The space before `preset` is outside the capture
                        # so the keyword token is exactly `preset`.
                        "name": "meta.reference.glitch",
                        "match": r"\b(use)\b(?:\s+(preset))?\s+([A-Za-z_][A-Za-z0-9_-]*)",
                        "captures": {
                            "1": {"name": "keyword.control.glitch"},
                            "2": {"name": "keyword.control.glitch"},
                            "3": {"name": "variable.other.reference.glitch"},
                        },
                    },
                    {
                        # `as <name>` — the name being defined on a layer line.
                        "name": "meta.reference.glitch",
                        "match": r"\b(as)\b\s+([A-Za-z_][A-Za-z0-9_-]*)",
                        "captures": {
                            "1": {"name": "keyword.control.glitch"},
                            "2": {"name": "variable.other.reference.glitch"},
                        },
                    },
                ],
            },
            "keyword": {
                "name": "keyword.control.glitch",
                "match": r"\b(" + alt(KEYWORDS) + r")\b",
            },
            "removed": {
                "name": "invalid.deprecated.glitch",
                "match": r"\b(" + alt(REMOVED) + r")\b",
            },
            "effect": {
                "name": "entity.name.function.glitch",
                "match": r"\b(" + alt(effects) + r")\b",
            },
            "blend": {
                "name": "support.constant.glitch",
                "match": r"\b(" + alt(blends) + r")\b",
            },
            "parameter": {
                "name": "variable.parameter.glitch",
                "match": r"\b(" + alt(params) + r")\b",
            },
            "enum": {
                "name": "constant.language.glitch",
                "match": r"\b(" + alt(enum_all) + r")\b",
            },
            "boolean": {
                "name": "constant.language.glitch",
                "match": r"\b(" + alt(BOOLS) + r")\b",
            },
            "number": {
                "patterns": [
                    {
                        # Fraction: 1/2 — matched before the plain number
                        # so the slash isn't left dangling.
                        "name": "constant.numeric.glitch",
                        "match": r"\b\d+/\d+\b",
                    },
                    {
                        # Number, with optional % or px suffix, and an
                        # optional range tail: 8, 0.02, 35%, 10px,
                        # 0.02..0.05, 8..24, 40%..80%. No trailing \b:
                        # % is a non-word char, so \b after it never
                        # matches (30% before `)` or end of line would
                        # tokenize as `30` + bare `%`).
                        "name": "constant.numeric.glitch",
                        "match": r"\b\d+(?:\.\d+)?(?:\.\.\d+(?:\.\d+)?)?(?:%|px)?",
                    },
                    {
                        # A bare range operator, for anything the number
                        # pattern above didn't swallow.
                        "name": "keyword.operator.range.glitch",
                        "match": r"\.\.",
                    },
                ],
            },
            "sigil": {
                "patterns": [
                    {
                        # $arg — a sub argument reference in a body.
                        "name": "variable.other.glitch",
                        "match": r"\$[A-Za-z_][A-Za-z0-9_]*",
                    },
                    {
                        # ? hole, optionally named (?name) — alias only.
                        "name": "variable.other.placeholder.glitch",
                        "match": r"\?[A-Za-z_][A-Za-z0-9_]*|\?",
                    },
                    {
                        # ! required marker on a sub signature arg.
                        "name": "keyword.operator.glitch",
                        "match": r"(?<=[A-Za-z0-9_])!",
                    },
                ],
            },
            "punctuation": {
                "patterns": [
                    {
                        "name": "punctuation.bracket.glitch",
                        "match": r"[(){}\[\]]",
                    },
                    {
                        "name": "punctuation.separator.glitch",
                        "match": r"[:,]",
                    },
                ],
            },
        },
    }


def main():
    """CLI entry: read primitives.json, rewrite the grammar file.

    --primitives overrides the default sibling-repo path; the
    output path is fixed (syntaxes/glitch.tmLanguage.json) so a
    re-run is always a reviewable diff, never a stray file.
    """
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--primitives",
        default=str(REPO.parent / "gigglebitch-api" / "primitives.json"),
    )
    args = ap.parse_args()
    primitives = json.loads(Path(args.primitives).read_text())
    grammar = build(primitives)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(grammar, indent=2) + "\n")
    # Sanity: every derived alternation must compile as a regex, and the
    # file must parse back.
    json.loads(OUT.read_text())
    for rule in grammar["repository"].values():
        for pat in rule.get("patterns", [rule]):
            if "match" in pat:
                re.compile(pat["match"])
    print(f"wrote {OUT} ({len(grammar['repository'])} repository rules)")


if __name__ == "__main__":
    sys.exit(main())
