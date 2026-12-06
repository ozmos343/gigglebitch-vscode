# gigglebitch — VS Code extension

language support for `.glitch` files — the gigglebitch DSL, the layered
image-glitching language behind https://glitch.casuconsulto.click/.

## what it does

- syntax highlighting for `.glitch` files: keywords (`layer`, `sub`, `alias`,
  `use`, `as`, `blend` / `fade`), all 29 effects, all 20 blends, parameter
  names, enum values, numbers / percentages / ranges (`a..b`) / fractions,
  `$arg` references, `?` alias holes, `!` required-arg markers, parens /
  braces / brackets, `#` comments
- snippets: layer line, paren-form filter, sub definition, alias, and the
  cel-shading sub (the worked example from the spec)
- editor configuration: `#` line comments, bracket pairs, auto-closing pairs
- live validation (optional, on by default): the document is checked against
  the gigglebitch API's `POST /dsl/validate` endpoint as you type, and
  errors show up as squiggles with the API's own `dsl:line:col` messages.
  set `gigglebitch.validateOnType` to `false` to turn it off, or point
  `gigglebitch.apiUrl` at another API host.

## install

from a `.vsix` (no marketplace release yet):

```sh
code --install-extension gigglebitch-0.1.0.vsix
```

or in VS Code: extensions view → `...` → install from VSIX.

to build the `.vsix` yourself:

```sh
npm install -g @vscode/vsce
vsce package
```

## the language, briefly

one line = one layer, max 20 layers. the `layer` keyword is optional — a
line starting with an effect name is a layer.

```
layer channel_shift amount 0.03 blend screen 0.8
blur(radius: 8) normal 50%
mirror vertical
```

subs group filters into a named subroutine; aliases parametrize one effect:

```
sub celshade(edge: 30%) {
  layer edges mode sobel threshold $edge
  layer invert
  layer blur mode gaussian radius 8
}
celshade blend soft_light 60%

alias softblur blur mode gaussian radius ?
softblur 12
```

values carry their meaning: `35%` is a percent, `1/2` is a fraction,
`10px` is pixels, `a..b` is a range that rolls deterministically from the
seed (default 343). `#` starts a comment to end of line.

full cheat sheet: https://glitch.casuconsulto.click/ — and the spec lives at
`specs/gigglebitch-dsl-v2.md` in the gigglebitch-api repo.

## regenerating the grammar

the effect / blend / parameter / enum lists in the grammar are derived from
the API registry, not hand-typed. re-run the generator after the registry
changes:

```sh
python3 scripts/generate-grammar.py
```

it reads `../gigglebitch-api/primitives.json` (override with
`--primitives <path>`) and rewrites `syntaxes/glitch.tmLanguage.json`.
check the diff before committing — a registry change should show up as
exactly the names that changed.

## known limits

- highlighting is positional, not semantic: a word that is both an effect
  and a parameter name (`invert`, `edges`) always highlights as an effect,
  and a defined sub/alias name highlights as a plain name unless it matches
  a known effect. the parser is the authority, not the colours.
- the DSL has no strings — the grammar doesn't invent any.
- `block` is highlighted as invalid: it was removed from the DSL, use `sub`.
- validation needs network access to the API (default
  https://api.casuconsulto.click). with no network the diagnostics just stay
  empty — no error is shown for the failed check itself.

## license

WTFPL.
