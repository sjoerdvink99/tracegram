# Contributing

Bug reports, new trace formats and fixes are welcome. You need Node 22 or later.

```bash
git clone https://github.com/sjoerdvink99/agentwatch && cd agentwatch
npm ci
npm run check
```

`npm run check` runs what CI runs. `npm link` makes the working copy your `agentwatch` command, and `claude --plugin-dir plugin` starts Claude Code with the working copy of the plugin. Run `npm run build` after a change to see it in either.

| | |
|---|---|
| `src/grammar/` | parse, print, match and check expressions |
| `src/standards/` | read trace formats into the grammar |
| `src/text/` | what the terminal and the Claude Code pane show |
| `src/cli/` | the command |
| `src/pane/` | the Claude Code pane, built into `plugin/hooks/register.js` |
| `grammar/` | test cases, the conventions of trace formats, and the built-in patterns, as data |
| `python/` | the PyPI package, which runs the same program |

- A change to the grammar or a reader comes with a case in `grammar/*.json`.
- A new trace format is usually a rule in `grammar/conventions.json` and a case in `grammar/standards.json`, without code.
- No comments in code. Name things so they read well.
- Note what users will see in `CHANGELOG.md`.

To release, date the *Unreleased* section of the changelog and run `npm version <x.y.z> && git push --follow-tags`. The tag publishes to npm and PyPI.

Your work is released under the [MIT License](LICENSE). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).
