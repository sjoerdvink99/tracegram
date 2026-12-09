<p align="center"><img src="docs/assets/logo.svg" width="96" alt=""></p>

<h1 align="center">tracegram</h1>

<p align="center">A grammar of agent processes: what an agent did and what it may do, with declarative views compiled to Vega.<br>
<a href="https://sjoerdvink99.github.io/tracegram/">Documentation</a> · <a href="https://sjoerdvink99.github.io/tracegram/quickstart/">Quickstart</a> · <a href="https://sjoerdvink99.github.io/tracegram/local/">Your own runs</a> · <a href="https://sjoerdvink99.github.io/tracegram/gallery/">Gallery</a> · <a href="https://sjoerdvink99.github.io/tracegram/playground/">Playground</a> · <a href="https://sjoerdvink99.github.io/tracegram/faq/">FAQ</a></p>

<p align="center"><a href="https://github.com/sjoerdvink99/tracegram/actions/workflows/ci.yml"><img src="https://github.com/sjoerdvink99/tracegram/actions/workflows/ci.yml/badge.svg" alt="CI"></a> <a href="https://www.npmjs.com/package/tracegram"><img src="https://img.shields.io/npm/v/tracegram" alt="npm"></a> <a href="https://pypi.org/project/tracegram/"><img src="https://img.shields.io/pypi/v/tracegram" alt="PyPI"></a> <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License"></a></p>

LLM agents run differently every time, so understanding an agent means looking at many of its runs. tracegram writes every run as an expression in one small formal grammar of agent processes, such as `human -> model -> tool.search! -> model`. The same syntax writes down a design, every run a system allows; a query, a pattern to find in runs; and a policy, what every run must keep, such as `every tool.delete after human.approve`. Declarative views count, compare and query those expressions, and compile to [Vega](https://vega.github.io/vega/), so a figure renders the same in a browser, a notebook, a paper or CI. A policy is checked over thousands of runs, in CI, and before each tool call of a live Claude Code session.

tracegram is a grammar of processes, not of graphics. Vega-Lite's sentences are charts; tracegram's sentences are runs, designs, queries and policies. Its thirteen views are a fixed vocabulary on top, each a defined aggregation of the expressions, and Vega does the drawing.

## Try it

400 real conversations of GPT-4o and Claude 3.5 Sonnet serving the same airline customers, from [τ-bench](https://github.com/sierra-research/tau-bench), as one page of linked views:

```bash
npx tracegram report https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl \
  --trace '{"run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model"}'
```

Or point it at your own runs. OpenTelemetry GenAI, OpenInference, LangSmith, Langfuse, the OpenAI Agents SDK, Inspect AI, OpenAI, Anthropic and Gemini transcripts, Claude Code, Codex, ATIF, SWE-agent and OpenHands are read as they are; a folder is one corpus, and two sources are compared:

```bash
npx tracegram report ~/.claude/projects/my-project/ --since 7d --open
npx tracegram report logs/model-a.eval logs/model-b.eval
npx tracegram check ~/.claude/projects/my-project/ --policy 'no tool.$x! -> model -> tool.$x!'
```

Or drop a file into the [playground](https://sjoerdvink99.github.io/tracegram/playground/): it is read in your browser and never leaves it.

![Two models, the same 50 customers](docs/figures/difference.svg)

## Use cases

Each question is one expression, which a view highlights, counts or compares on real runs ([Use cases](https://sjoerdvink99.github.io/tracegram/cases/)):

- **Where runs go wrong.** `_! -> ...`: in 36 of 58 failed Magentic-One runs the decisive error falls within the first ten turns.
- **Stuck and recovering.** `tool.$x! -> model -> tool.$x!`: unresolved SWE-agent runs repeat a failing command at once twice as often as resolved ones.
- **Agents that collide.** `model.plan -> ... -> model.plan`: Magentic-One runs labelled inter-agent misalignment throw away their plan five times as often.
- **Acting without asking.** `no ⟨change⟩ -> ~human* -> ⟨change⟩`: τ-bench runs that change a booking twice without asking pass 20% of the time, the others 50%.
- **A new version.** `human -> model -> human -> ...`: GPT-4o asks the customer first in 99% of runs, Claude 3.5 Sonnet in 64%.

## Install

```bash
pip install "tracegram[save]"
npm install tracegram
```

Import it as `import tracegram` in Python, or from `tracegram` in TypeScript and the browser. Both packages install the same `tracegram` command; the Python one also writes PNG and PDF, without Node or a browser.

## The grammar

```text
policy   :-  clause ( "&" clause )*
clause   :-  process | "no" process | ( "every" | "no" ) step ( "after" | "before" | "with" ) step
process  :-  term ( "->" term )* | term ( "||" term )* | term ( "|" term )*
term     :-  "..." | ( step | "(" process ")" ) repeat*
step     :-  "~"? actor ( "." name )? ( "@" key )? sig? body? "!"?
actor    :-  "model" | "tool" | "agent" | "human" | "code" | "_"
key      :-  name | string | "$" name
body     :-  "{" process "}"
sig      :-  "(" reps? ( "=>" reps? )? ")"
reps     :-  rep ( "," rep )*
rep      :-  role ( ":" medium )? "[]"?
repeat   :-  "*" | "+" | "?" | "{" n ( "," m? )? "}" | "[" ( n ( "," m? )? )? "]"
```

```text
agent loop     (model -> tool[])* -> model
routing        model.route -> (agent.billing | agent.tech | model.answer)
orchestrator   model.plan(=> task:text[]) -> agent.worker{ (model -> tool[])* -> model }[] -> model.synthesize
```

Steps compose in sequence `->` or in parallel `||`, repeat, branch with `|`, delegate to a nested context `{…}`, touch a resource `@`, and fail `!`; a process joins its terms with one operator. Patterns leave things open: `_` is any step, `...` any process, `~tool.delete` any step but that one, and `$f` a variable. A **trace** is one run, built from your records; a **design** is drawn as a `diagram` and tested with `conforms`; a **query** is found with `find` and emphasised with `highlight`; a **policy** joins designs and rules with `&` and is tested with `check`. See [Grammar](https://sjoerdvink99.github.io/tracegram/grammar/).

## A view

A JSON spec holds the records, maps their fields to the grammar with `trace`, and names a view:

```json
{
  "mark": "icicle",
  "level": "names",
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model" }
}
```

Each run becomes a trace such as `human -> model -> tool.get_user_details -> model`, and the icicle above merges the runs by how they start: Claude 3.5 Sonnet looks up a reservation straight after the customer's first message in 34% of its runs, GPT-4o in 1%. The spec renders the same anywhere:

```bash
npx tracegram view.json -o figure.svg
uvx --from "tracegram[save]" tracegram view.json -o figure.pdf
```

```ts
import { embed } from "tracegram";

const view = await embed(element, spec);
view.on("select", ({ picked }) => console.log(picked));
```

```python
import tracegram

tracegram.Chart(spec).save("figure.pdf")
runs = tracegram.Corpus(tracegram.read("tau-bench.jsonl", {"run": "run", "actor": "actor", "name": "tool", "failed": "failed"}))
runs.conformance("(human -> model -> (tool -> model)*)+ -> (human | tool.transfer_to_human_agents)")
runs.find("(tool! -> model){2,}")
```

| Mark | Shows |
|---|---|
| `diagram` | a design, written as an expression, as a railroad diagram |
| `timeline`, `handoffs` | one run: when each step ran, and how control passes between agents and people |
| `icicle`, `sankey` | runs merged by shared prefix, and how they flow through their first steps |
| `variants` | each distinct run, ranked by frequency |
| `transitions`, `graph` | how often each step directly follows another, as a matrix or a process graph |
| `activities`, `durations` | how often each step occurs and fails, and how long it takes |
| `sequences`, `distribution` | every run as a row of steps, and how runs spread over their length, failures or duration |
| `projection` | variants placed so that similar runs lie close |

Views compose with `vconcat`, `hconcat` and `facet`, link through selections, and compare two groups of runs on one diverging scale. Every count is defined over the traces: see [Aggregation](https://sjoerdvink99.github.io/tracegram/aggregation/). The compiled Vega spec is self-contained, uses no custom functions, and opens unchanged in the [Vega Editor](https://vega.github.io/editor/).

## With an agent

[`skills/tracegram`](skills/tracegram/SKILL.md) is an Agent Skill that teaches Claude Code and other agents to analyse, compare and draw your runs, and to look at the figures they make. [`skills/sessions`](skills/sessions/SKILL.md) reports on your own Claude Code sessions: `/tracegram:sessions` opens a page of the project you are in and counts its retry loops, repairs and collisions. In Claude Code:

```text
/plugin install tracegram --marketplace sjoerdvink99/tracegram
```

From a checkout, `make local` installs the working copy as the `tracegram` command, and `/plugin marketplace add /path/to/tracegram` its plugin. `tracegram guard` checks each tool call of a session against a policy before it runs: see [Your own runs](https://sjoerdvink99.github.io/tracegram/local/).

For other agents, copy `skills/tracegram` into their skills folder, or point them at [`llms.txt`](https://sjoerdvink99.github.io/tracegram/llms.txt).

## Layout

```
grammar/    the contract both languages pass: fixtures, tables, standards, mappings, specs, conventions, the report and the schema
js/         the TypeScript library and CLI, and the only compiler to Vega
python/     the Python package: grammar, corpus analysis, readers, exports, charts and the CLI
examples/   a TypeScript explorer, a CI report, a plain web page, notebooks, benchmarks, and the scripts that build the data
docs/       the documentation site, its playground, and the real event logs every example reads
skills/     Agent Skills for analysing and drawing runs, and for your own Claude Code sessions
```

## Cite

If tracegram helps your research, please cite it:

```bibtex
@software{vink2026tracegram,
  author  = {Vink, Sjoerd},
  title   = {tracegram: A Grammar of Agent Processes, with Declarative Views Compiled to Vega},
  year    = {2026},
  url     = {https://github.com/sjoerdvink99/tracegram}
}
```

## Contribute

With Node 22+ and Python 3.10+, `make install` sets up both packages and `make check` runs what CI runs. See [CONTRIBUTING.md](CONTRIBUTING.md). Released under the [MIT License](LICENSE); the data in `docs/assets` keeps the licenses in its [NOTICE](docs/assets/NOTICE.txt).
