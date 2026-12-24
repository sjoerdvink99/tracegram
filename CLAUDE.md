# agentwatch

See what an agent does, live in the terminal, in a grammar of agent processes. `npx agentwatch`, `uvx agentwatch` and `/agentwatch` in Claude Code work without set-up. The grammar is the center: one syntax for a run (trace), every run a system allows (design), a pattern to find (query) and what every run must keep (policy). Everything else reads into it or shows it.

## Layout

- `src/grammar/`: `ast`, `parse`, `print`, `trace` (ground an expression), `match` (find a query), `order` and `check` (policies), `fold` (repeats).
- `src/standards/`: one reader per family of trace formats, `read.ts` to detect them, `commands.ts` to name shell steps by program and subcommand, `channels.ts` and `mapping.ts` for `--trace`.
- `src/text/`: what is shown, pure and without Node. `layout` writes a trace as lines, one turn each, always a valid expression. `work` tells the kind of work of each step, `names` sums up steps by file and command, and `graph` puts them in a row for each round of work and a branch for each agent. `together` joins agents at work at the same time into one trace of the files they share. `scene` and `screen` are the live view and its state, `agents` the screen of all sessions, `stats` and `findings` the statistics.
- `src/cli/`: Node only. `main` loads one module per command. `follow` reads sessions as they grow, `live` and `keys` run the screen, `install` writes the hook of `guard`.
- `src/pane/`: the Claude Code pane, bundled to `plugin/hooks/register.js`. `claude-code.d.ts` declares the part of the plugin API it uses.
- `grammar/`: `fixtures.json` (grammar cases), `standards.json` and `mappings.json` (reader cases), `inspect.eval` (an archive for the tests), `conventions.json` (telemetry to actors), `work.json` (the words that tell the kind of work of a tool or command), `patterns.json` (the built-in policies with advice, and when a failure counts as recovered; `together` ones are checked on agents at work at the same time).
- `python/`: the PyPI package. It runs the built program with the Node of `nodejs-wheel-binaries` and has no logic of its own.
- `plugin/`: the Claude Code plugin with the pane and the `analyze` skill, installed through `.claude-plugin/marketplace.json`.

## Commands

- `npm run check`: lint, types, tests with coverage thresholds, build, and that the plugin's bundle is up to date.
- `npm run build`: the command, the pane and the program inside `python/`. `npm run format`: Prettier.
- `npm link`: the working copy as the `agentwatch` command. `claude plugin validate plugin` checks the plugin.
- `npm version <x.y.z> && git push --follow-tags`: release to npm and PyPI. `package.json` holds the only version.

## Rules

- No comments in code. Name things so they read well.
- No runtime dependencies. No unused code, files or exports.
- A change to the grammar or a reader gets a case in `grammar/*.json`.
- Invalid input fails with a message that says where. Readers skip what they cannot read.
- What the terminal and the pane show is decided in `src/text` alone. They show the structure of a run, never its text or the arguments of a command.
- In `src/pane`, only functions at the top level of the module take `$`, which the plugin validator requires.
- `guard` never exits with 2, because Claude Code would block the call.
- The pictures in `docs/assets` are drawn from real sessions by `test/docs.test.ts`. After a change to the view, `npx vitest run -u` redraws them. Staged examples say so.
- Keep the docs in step with the code, and short.
- Never credit Claude in commits or pull requests.
