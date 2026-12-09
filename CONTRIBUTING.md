# Contributing

Thanks for helping. Bug reports, new readers, new marks and docs fixes are all welcome.

## Set up

You need Node 22+ (see `.nvmrc`) and Python 3.10+. `make check` runs what CI runs.

```bash
git clone https://github.com/sjoerdvink99/tracegram && cd tracegram
python -m venv .venv && source .venv/bin/activate
make install
make check
```

`make local` installs the working copy as the `tracegram` command, so `tracegram report ~/.claude/projects/<project>` and the plugin's skills use your changes.

## Where things live

| | |
|---|---|
| `grammar/` | the contract both languages pass: `fixtures.json` (grammar), `tables.json` (tables), `standards.json` (readers), `mappings.json` (mappings), `specs.json` (views), `conventions.json` (telemetry to actors) |
| `js/src/` | the npm package: grammar, the view compiler to Vega, marks, `render`, `embed`, readers, CLI |
| `python/src/tracegram/` | the PyPI package: grammar, corpus analysis, readers, exports, charts, CLI |
| `docs/` | the site and its playground, built with `make docs`; `docs/assets` holds the event logs every example and test reads |
| `examples/` | programs on the public API; `examples/data` rebuilds `docs/assets` with `make data` |
| `skills/` | the Agent Skills, `tracegram` and `sessions`, installable as a Claude Code plugin through `.claude-plugin/` |

## Tests

`make test` runs both suites and fails below their coverage thresholds (`js/vitest.config.ts` and the `Makefile`); `make check` adds lint, generated files and examples, as CI does.

| Suite | Holds |
|---|---|
| `grammar/*.json` | the cases both languages pass: parsing, printing, matching, abstraction, the tables, readers, mappings and view specs |
| `js/test/aggregation.test.ts` | every corpus mark's counts against the grammar, at every level, with groups, a selection and a query, on real and generated corpora |
| `js/test/tables.test.ts`, `python/tests/test_tables.py` | the tables of `grammar/tables.json` in both languages |
| `js/test/scale.test.ts` | that a compiled spec grows with distinct variants, not with runs times steps |
| `js/test/random.test.ts` | random expressions and corpora round-trip, match their own traces and render finitely |
| `js/test/render.test.ts` | the dataflow, and that every view stays within its width, alone and stacked |
| `js/test/docs.test.ts` | every `tracegram` block in the docs renders from the repository's data, and every spec of the Agent Skill validates |
| `js/test/embed.test.ts`, `cli.test.ts`, `files.test.ts` | interaction, the widget, the playground, the CLI and the files and URLs it reads |
| `python/tests/` | the Python grammar, corpus analysis, readers, exports, charts, saved figures, the CLI and the notebooks |

A change to how a mark counts keeps `aggregation.test.ts` green; a new corpus mark adds its measure there.

## Rules

1. **Python and TypeScript agree.** A change to the grammar, a reader or a spec comes with a case in `grammar/*.json`. Both suites run it.
2. **Stability first.** Invalid input raises `ParseError`, `SpecError`, `TraceError` or `TypeError` with a location. Readers skip what they don't recognise. Every valid spec renders.
3. **Views read tables.** A view is a Vega dataflow over the tables in `js/src/data/tables.ts`; it never imports the grammar (ESLint checks this), and never writes rows per run and step.
4. **A new view property** goes in `js/src/spec.ts`, `js/src/validate.ts` and `grammar/specs.json`, then `make build` to regenerate the schema and bundles. Commit the generated files.
5. **A new telemetry dialect** is usually a rule in `grammar/conventions.json` plus a real-shaped case in `grammar/standards.json`, with no code.
6. **Real data in the docs.** A docs spec names its data by `https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/<file>`, so it renders wherever it is pasted; the site and the tests serve that file from `docs/assets`.
7. **Style.** TypeScript, not JavaScript. No comments in code: name things so they read well. `make lint` must pass.
8. **Docs.** Keep the docs and READMEs in step with the code, and short.

## Pull requests

Keep a pull request to one change, add the tests that prove it, and note user-facing changes in `CHANGELOG.md` under *Unreleased*. CI must be green.

## Releasing

```bash
make version VERSION=0.2.0
git commit -am "Release 0.2.0" && git tag v0.2.0 && git push --follow-tags
```

`make version` sets the version in both packages and `CITATION.cff`, and dates the *Unreleased* changes. The tag runs the release workflow: it checks that every version matches the tag, runs CI, publishes to npm and PyPI by trusted publishing, and creates the GitHub release from the changelog. The docs deploy from `main` after CI passes.

By contributing you agree that your work is released under the [MIT License](LICENSE) and that you follow the [Code of Conduct](CODE_OF_CONDUCT.md).
