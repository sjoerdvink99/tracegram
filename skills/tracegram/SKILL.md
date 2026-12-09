---
name: tracegram
description: Analyse, compare and draw runs of LLM agents with tracegram, a grammar of agent processes. Use when asked to look at, summarize, debug, compare or make figures of agent traces, trajectories, sessions or eval logs, such as Claude Code or Codex sessions, OpenTelemetry or OpenInference spans, LangSmith or Langfuse exports, Inspect AI .eval logs, OpenAI, Anthropic or Gemini transcripts, SWE-agent or OpenHands trajectories, or any JSONL of agent steps.
---

# tracegram

tracegram writes every run of an agent as an expression in a small grammar, such as `human -> model -> tool.search! -> model`, and counts, compares and draws many runs at once. A view is a JSON spec: the records in `data`, a `trace` mapping from their fields to the grammar, and a `mark`. Everything below runs headless.

## 1. Find the runs

| Source | Where |
|---|---|
| Claude Code | `~/.claude/projects/<project>/`: one `.jsonl` per session, sub-agents beside it |
| Codex CLI | `~/.codex/sessions/` |
| Inspect AI | `logs/*.eval` |
| OpenTelemetry, OpenInference, LangSmith, Langfuse, OpenAI Agents SDK | an exported `.json` or `.jsonl` |
| SWE-agent, OpenHands, ATIF | `.traj`, `.json` or `.jsonl` trajectories |

These formats need no mapping, and a folder reads as one corpus. Records of any other shape need a `trace` mapping that names their fields, such as `{"run": "session", "actor": "type", "name": "tool", "start": "start", "end": "end", "failed": "error"}`. `actor` values must be, or be mapped to, `model`, `tool`, `agent`, `human` or `code`: `{"field": "type", "map": {"llm": "model"}}`.

## 2. Get the facts as text

Read the corpus in Python and print what it does. Requires `uv` (or `pip install "tracegram[save]"`):

```bash
uv run --with "tracegram[save]" python - <<'PY'
import tracegram
runs = tracegram.Corpus(tracegram.read("logs/"))
print(len(runs), "runs")
print(runs.variants(level="actors", loops="fold").head(10).to_string())
print(runs.find("tool!")["match"].value_counts().head(10).to_string())
print(runs.find("(tool! -> model){2,}").head(10).to_string())
PY
```

- `tracegram.read(path, mapping)` takes a file, a folder or a URL, and a mapping for records in no standard.
- `runs.variants(level, loops)` ranks distinct runs; on long runs use `level="actors"` and `loops="fold"`, or nearly every run is distinct.
- `runs.find(query)` lists every match of a query; `runs.where(query)` keeps the runs with one; `runs.check(policy)` lists every violation of a policy, with its steps; `runs.conformance(policy)` is the share of runs that keep it.
- Patterns: `_` is any one step, `...` any process, `~tool.Bash` any step but that one, `tool.$x` and `tool@$f` variables for one name or one file throughout. A process joins its terms with one operator: write `model -> (tool.a || tool.b)`.
- Policies join designs and rules with `&`: `every tool.delete after human.approve`, `no tool@$f with tool.Edit@$f` (two steps on one file at the same time), `no tool.$x! -> model -> tool.$x!`. `tracegram check <runs> --policy '...'` prints the same from the command line.
- `tracegram.Diff(a, b, labels=("before", "after"), queries={"retry": "tool! -> model -> tool"}).metrics()` compares two corpora.

## 3. Draw a view and look at it

Write the spec to a file. `data.url` is a file relative to the spec, or a URL:

```json
{ "mark": "transitions", "count": "runs", "limit": 12,
  "data": { "url": "events.jsonl" },
  "trace": { "run": "session", "actor": "type", "name": "tool", "failed": "error", "group": "model" } }
```

Render it as a PNG and read the image to check it, then fix and render again:

```bash
uvx --from "tracegram[save]" tracegram view.json -o figure.png
```

`.svg`, `.pdf`, `.vg.json` and `.html` work too; `npx -y tracegram view.json -o figure.svg` needs only Node. A wrong spec fails with the path of what is wrong, such as `tracegram: spec.level: expected one of full, names, actors`: fix that property. The schema is at https://cdn.jsdelivr.net/npm/tracegram/dist/view.schema.json.

| Question | Mark |
|---|---|
| which runs are alike, and how often | `variants` |
| where runs branch after a shared start | `icicle`, `sankey` |
| which step follows which | `transitions`, `graph` |
| which steps occur and fail most | `activities` |
| how long steps take | `durations` (needs times) |
| how runs spread in length, failures or duration | `distribution` |
| every run as a row | `sequences` |
| what one run did | `timeline` (needs times), `handoffs` |
| what a design allows | `diagram` with `"process": "(model -> tool[])* -> model"` |

- `level` (`full`, `names`, `actors`) and `loops` (`count`, `fold`) set how much of each step and loop is kept. Rename tools into categories with `"name": {"field": "tool", "map": {"grep": "search", "find": "search"}}`.
- `"group": "model"` in `trace` compares two values of a field; `{ "facet": { "field": "model" }, "spec": view }` draws one panel per value.
- `limit` caps the items drawn; the rest fold into one remainder.
- `highlight` takes a query, such as `"(tool! -> model){2,}"` for repeated failures, and `policy` a policy whose breaking steps it marks; `transform: [{ "filter": { "field": "session", "equal": "s1" } }]` keeps some records.
- `vconcat` and `hconcat` combine views that share `data` and `trace`; `params` and `filter` link them.

## 4. Give the user an interactive page

```bash
npx -y tracegram report <file-folder-or-url> -o report.html
npx -y tracegram report before.jsonl after.jsonl -o report.html
npx -y tracegram report events.jsonl --trace '{"run": "session", "actor": "type"}' -o report.html
```

The page links variants, activities, transitions and run lengths, adds a timeline when steps have times, and prints its spec. Two sources are compared, one group each. `-o report.png` with the Python `tracegram` gives the same page as an image to read.

## Grammar

Steps are `actor.name`, with actors `model`, `tool`, `agent`, `human`, `code`, and `@` the file they touched: `tool.Edit@"src/app.ts"`. Sequence `->`, parallel `||`, choice `|`, one operator per level unless parenthesised, repeat `{m,n}`, `*`, `+`, `?`, parallel copies `[m,n]` and `[]`, a nested context `agent.worker{ ... }`, failure `!`. In queries, `_` matches any one step and `...` any process: `_! -> ...` is a failure and everything after it. The full reference for writing specs is https://sjoerdvink99.github.io/tracegram/llms.txt.

## Report back

Say what the view shows and what it counts (runs, share of runs, or steps per run), give the numbers you read in step 2, name the files you wrote, and include the spec so the user can change it.
