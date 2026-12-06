# State — wunaiwuhuang.github.io

> Updated: 2026-12-06
> Charter: `CHARTER.md` v2026-12-06 · sha256 `37AB48DCC88F60C49D470A553DAC4A3A5382F1B3C30669093B57E2023BB5DBB9`
> Keep this short: current state, decisions, evidence pointers, open items.

## Goal

Add a Tools module and the first browser tool (Gibson Assembly calculator) without changing the
existing Hugo + Stack + GitHub Pages architecture.

## Status

| Task | Result |
|---|---|
| T1 Tools scaffold | PASS — menu, `/tools/`, single-page shell, YAML archetype |
| T2 Gibson calculator | PASS — 4 files, reference vectors, 1000/1000 rounding, Edge CDP |
| T3 README | PASS — tree, content conventions, “Add a New Tool” |
| Independent review | PASS — build, independent Node reference, Edge CDP, git/theme audit |
| Deploy | Pending human R2 approval |

## Decisions

- Tools are single-file pages: `content/tools/<slug>.md` (not leaf bundles).
- Each tool has its own partial (`layouts/_partials/tools/<slug>.html`) and JS
  (`assets/js/tools/<slug>.js`); the JS is loaded only on that tool page via Hugo Pipes.
- Tool pages do not use KaTeX and do not add external APIs/scripts/fonts. The theme's existing
  Lato font and main JS are baseline. The tool page has no tool-specific CDN request.
- No batch mode in v1; no homepage Tools card (navigation only).
- Local Hugo: `D:\00DOCUMENT\Mygithub\.tools\hugo\0.169.0\hugo.exe` (Extended 0.169.0).

## Evidence

- Build: `hugo --minify --cleanDestinationDir` → 171 pages, exit 0; tool page 13,373 B;
  fingerprinted JS with SRI; no `katex` / `jsdelivr`; `/archives/` and homepage Latest exclude tools.
- Independent Node reference: 4 reference vectors, 2-insert case, 20.04/14.96 normalization,
  empty inserts, 1000/1000 rounding property, pure TSV, Total mass/fmol — all PASS.
- Browser: Edge 158 headless + CDP; calculator interactions, list page, 390px, dark mode,
  clipboard, XSS — PASS. Screenshots: `D:\AIagent\tmp\opencode\ga-test\shots\`.
- Git: modified `hugo.toml`, `README.md`, `assets/scss/custom.scss`; new `content/tools/`,
  `layouts/tools/`, `layouts/_partials/tools/`, `assets/js/tools/`, `archetypes/tools.md`,
  `CHARTER.md`, `docs/state.md`. Theme submodule remains `3e123a3` (v4.0.3).
- No `.github/workflows`, `gh-pages`, or theme changes; no `public/`/`resources/` tracked.

## Open items

- Human approval to commit/push to `master` (triggers GitHub Pages deploy).
- Human confirmation of `CHARTER.md`.
- Optional later: homepage Tools card, batch mode, real OneNote/mobile manual check.
