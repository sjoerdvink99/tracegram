# Changelog

## Unreleased

tracegram is now a terminal tool, with the grammar at its core.

- **Live.** `tracegram` follows the newest Claude Code or Codex session of the folder you are in and writes it as an expression while it grows. Search it with a query or a policy.
- **In Claude Code.** `/tracegram` shows the same view in a pane beside the chat, and `/tracegram:analyze` answers questions about your runs. It replaces the skills `/tracegram:tracegram` and `/tracegram:sessions`.
- **Agents that collide.** Agents at work at the same time become one trace, `agent.a{ … } || agent.b{ … }`. The live view, `stats`, `check` and `guard` find two of them changing one file at once.
- **`stats` and `find`.** Count steps, failures and patterns over all sessions, and search them with a query.
- **No source needed.** `stats`, `find` and `check` read the sessions of the folder you are in when you name none, and any number of files, folders and URLs when you do.
- **Quoted names.** A name, like a file, can be a quoted string: `tool."web-search"`. Parse errors say what was expected.
- **Python.** `uvx tracegram` runs the same program as `npx tracegram`.
- **Removed.** The views, the Vega compiler, `tracegram report`, the TypeScript and Python libraries, and the documentation site. Version 0.2 keeps them.
- **Fixed.** Running and forked sub-agents of Claude Code are read correctly, and file names stay relative to the folder a session started in.

## 0.2.1 (2026-12-09)

- **Fixes.** The npm package keeps its `tracegram` command: the release builds before it publishes, so npm no longer drops the `bin` it cannot find. 0.2.0 was published to PyPI only.

## 0.2.0 (2026-12-09)

- **Policies.** A policy joins designs and rules with `&`: `no P` for a pattern that must not occur, and `every` or `no` with `after`, `before` or `with` for two steps in the run's order, across parallel branches and sub-agents. `check(run, policy)` in both languages returns each violation with its steps; with `partial` it reports only what no continuation of a running session can repair. `Corpus.check` and `Corpus.conformance` take a policy.
- **Patterns.** `...` matches any process, `~` any one step but the one named, and `$x` a variable that stands for one name or resource throughout an expression.
- **Resources.** `@` names the file or other resource a step touched: `tool.Edit@"src/app.ts"`. Readers take it from a tool call's `file_path`, `notebook_path`, `path` or `filename`, relative to a Claude Code session's directory; a `trace` mapping takes it from `resource`. Resources are kept at `level: "full"`, in paths.
- **Checks and guards.** `tracegram check <runs> --policy …` prints each clause with the runs that break it and exits with 1, for CI. `tracegram guard` answers a Claude Code PreToolUse hook and asks, or denies, when a tool call would break the policy. `tracegram report` takes `--policy`, which puts the breaking runs first, `--since`, `--no-resources` and `--open`. A view takes `policy` as it takes `highlight`.
- **Your own runs.** A docs page on reading, checking and guarding your Claude Code sessions; the plugin's `/tracegram:sessions` skill reports on the project you are in; `make local` installs the working copy as the `tracegram` command.
- **Use cases.** Five questions on real runs, each answered by one expression whose numbers the test suite recomputes: where runs go wrong, stuck and recovering, agents that collide, acting without asking, and a new version.
- **Changed.** A process joins its terms with one operator: `model -> tool.a || tool.b` is now an error, written `model -> (tool.a || tool.b)`, and every expression prints with the parentheses. `_` matches one step, never a parallel block: write `...` for any process, where `_*` stood before. Reports embed the traced runs, never the records they were read from.
- **Real data everywhere.** The docs, the gallery, the playground, the examples and the tests read five event logs of real agents in `docs/assets`: τ-bench conversations of GPT-4o and Claude 3.5 Sonnet, Claude Code sessions from Trace Commons, Magentic-One teams from Who&When, SWE-agent trajectories, and Magentic-One teams labelled by MAST from MAD. Scripts in `examples/data` rebuild them; the synthetic data and `generate.py` are gone.
- **Specs that travel.** Every spec in the docs names its data by a GitHub URL, so a copied spec renders as it is in the CLI, in Python and in a page. Each figure in the docs opens in the playground.
- **URLs as sources.** `tracegram report` and `tracegram.read` take a URL as they take a file, `.eval` archives included, and Python charts read a `data.url` that is a URL.
- **A CLI in Python.** `pip install tracegram` installs the `tracegram` command of the npm package, which with the `save` extra also writes `.png` and `.pdf`: `uvx --from "tracegram[save]" tracegram view.json -o figure.png`.
- **Mappings inline.** `--trace` takes the mapping as JSON as well as a file.
- **Agents.** The Agent Skill works headless: facts as text from Python, a PNG to look at, an interactive page for the user. It installs in Claude Code with `/plugin install tracegram --marketplace sjoerdvink99/tracegram`.
- **Docs.** A short home page on the idea; a Use cases page on where runs go wrong, self-repair and agents that collide, each answered with one expression on real runs, with notebooks to match; an FAQ on why a grammar and not just traces, and why it is a grammar of processes, not of graphics; the examples in the gallery.
- **Fixes.** Views in a `vconcat` stay within their width: the row labels of `transitions` and the axis of `distribution` no longer push every view to the right, `graph` spreads its nodes over its width instead of a fixed spacing, the last bin of `distribution` no longer reaches past its axis, and the captions of `activities`, `durations` and `projection` are cut to fit. The CLI reads an empty file as no records. `sankey` and `variants` draw the same in the Vega of vl-convert, so figures saved from Python match the browser. The OpenAI Agents reader numbers spans the same way in Python as in TypeScript. The npm package needs Node 20 or later.

## 0.1.0 (2026-11-26)

The first release, as `tracegram` on npm and PyPI.

- **Grammar.** Five actors, sequence, parallel, choice, repetition in sequence `{m,n}` and in parallel `[m,n]`, nested contexts, signatures and failure. Parsing, printing, conformance, queries, abstraction to `full`, `names` or `actors` with loops counted or folded, and sampling, in TypeScript and Python, held to one shared set of cases.
- **Data.** A view's `data` holds records, inline or at a `url`, filtered by `transform`. A `trace` mapping says which fields are the run, the actor, the name, the step and its parent, the time, the failure and the group. One `read` detects OpenTelemetry GenAI and OpenInference, OpenLLMetry, Langfuse, LangSmith, the OpenAI Agents SDK, Inspect AI, OpenAI, Anthropic and Gemini transcripts, Codex CLI, Claude Code with its sub-agents, ATIF, SWE-agent and OpenHands. Exports to OTLP/JSON, XES, OCEL 2.0, BPMN 2.0 and pm4py process trees.
- **Views.** `diagram`, `timeline`, `handoffs`, `icicle`, `variants`, `transitions`, `graph`, `sankey`, `activities`, `sequences`, `distribution`, `durations` and `projection`, composed with `vconcat`, `hconcat` and `facet`, with two groups of runs compared on one diverging scale, and a JSON Schema for every spec.
- **Aggregation.** A corpus is six tables, `runs`, `variants`, `tokens`, `steps`, `pairs` and `times`. Every corpus view abstracts, reads, counts, ranks and folds runs with stated units, and both test suites check that counts roll up across levels, every run conforms to its own abstraction, parallel steps never pair, and nothing is dropped.
- **Compiled to Vega.** `compile` returns a self-contained Vega spec whose dataflow counts and recounts under interaction; `render` and `embed` run it, with selections, tooltips, a level switch and a `select` event.
- **Reports and figures.** `tracegram report` writes one page of linked views of a file, a folder or two sources compared. Python charts show in notebooks and save `.svg`, `.png` and `.pdf` with the `save` extra, without Node.
- **Bounded.** Expressions nest at most 64 levels, traces have at most 100,000 steps, and sizes are at most 1,000,000. Invalid input raises `ParseError`, `TraceError`, `SpecError` or `TypeError` with a location; readers skip what they cannot read.
