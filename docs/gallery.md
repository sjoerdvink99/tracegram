# Gallery

Every figure below is drawn from its spec, from public data of real agents. For figures that answer a question, see [Use cases](cases.md). Click **Spec** under a figure to show it, copy it and render it anywhere: its data is a URL. **Playground** opens it to edit.

## The data

| File | Runs | Of | Source |
|---|---|---|---|
| [`tau-bench.jsonl`](https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl) | 400 | GPT-4o and Claude 3.5 Sonnet serving the same 50 airline customers, 4 times each | [τ-bench](https://github.com/sierra-research/tau-bench) (MIT) |
| [`claude-code.jsonl`](https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/claude-code.jsonl) | 28 | Claude Code sessions on open-source projects, timed | [Trace Commons](https://huggingface.co/datasets/trace-commons/agent-traces) (CC BY 4.0) |
| [`magentic-one.jsonl`](https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/magentic-one.jsonl) | 58 | Magentic-One teams on GAIA and AssistantBench tasks, each with its decisive error marked | [Who&When](https://huggingface.co/datasets/Kevin355/Who_and_When) (MIT) |
| [`swe-agent.jsonl`](https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/swe-agent.jsonl) | 400 | SWE-agent fixing 57 GitHub issues with three models | [nebius/SWE-agent-trajectories](https://huggingface.co/datasets/nebius/SWE-agent-trajectories) (CC BY 4.0) |
| [`mast.jsonl`](https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/mast.jsonl) | 158 | Magentic-One teams on GAIA tasks, each labelled aligned or misaligned between its agents | [MAD](https://huggingface.co/datasets/mcemri/MAD), from [MAST](https://arxiv.org/abs/2503.13657) (CC BY 4.0) |

Each is an event log with one record per step, made by a script in [`examples/data`](https://github.com/sjoerdvink99/tracegram/tree/main/examples/data) that keeps the structure of each run and none of its text. A `trace` mapping in every spec says which field is what:

```json
{"run":"gpt-4o/12/0","actor":"human","model":"gpt-4o","task":12,"trial":0,"outcome":"pass"}
{"run":"gpt-4o/12/0","actor":"model"}
{"run":"gpt-4o/12/0","actor":"tool","tool":"book_reservation","failed":true}
```

```json
"trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model" }
```

## One run

### Steps over time

A Claude Code session that retries a failing shell command four times before it gets going. A `transform` keeps its records.

```tracegram
{ "mark": "timeline",
  "transform": [{ "filter": { "field": "session", "equal": "0ca72c0c" } }],
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/claude-code.jsonl" },
  "trace": { "run": "session", "actor": "actor", "name": "name", "start": "start", "end": "end", "failed": "failed" } }
```

### Pick a run

Click a row: the timeline below draws the selected session.

```tracegram
{ "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/claude-code.jsonl" },
  "trace": { "run": "session", "actor": "actor", "name": "name", "start": "start", "end": "end", "failed": "failed" },
  "vconcat": [
    { "mark": "sequences", "params": [{ "name": "picked", "select": "click", "value": ["da6566ff"] }], "highlight": { "param": "picked" } },
    { "mark": "timeline", "filter": { "param": "picked" } }
  ] }
```

### Hand-offs between agents

The Magentic-One orchestrator hands a task to its web surfer, file surfer and terminal, the question behind the conversation overview of [AGDebugger](https://arxiv.org/abs/2503.02068) and the agent interactions of [AgentLens](https://arxiv.org/abs/2402.08995). The step marked failed is the decisive error the annotators found: here, the second call to the terminal.

```tracegram
{ "mark": "handoffs",
  "transform": [{ "filter": { "field": "task", "equal": "14" } }],
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/magentic-one.jsonl" },
  "trace": { "run": "task", "step": "step", "parent": "parent", "actor": "actor", "name": "name", "failed": "failed" } }
```

### Action graph of one run

Repeated actions merge into one node, so loops and backtracking show as returning arcs, as in [Graphectory](https://arxiv.org/abs/2512.02393).

```tracegram
{ "mark": "graph",
  "transform": [{ "filter": { "field": "session", "equal": "0ca72c0c" } }],
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/claude-code.jsonl" },
  "trace": { "run": "session", "actor": "actor", "name": "name", "start": "start", "end": "end", "failed": "failed" } }
```

## Many runs

### Shared prefixes

400 conversations of an airline agent, merged by how they start. Most ask the customer back first; one in five looks up a reservation at once. Runs in which a failed tool call is followed by the model are emphasised.

```tracegram
{ "mark": "icicle", "level": "names", "height": 260, "highlight": "tool! -> model",
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed" } }
```

### Variants

Each distinct run, ranked by how often it occurs. With loops folded, a conversation is the shape of its turns.

```tracegram
{ "mark": "variants", "level": "actors", "loops": "fold", "limit": 10,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed" } }
```

### Transitions

How often each step directly follows another, per run.

```tracegram
{ "mark": "transitions", "limit": 12,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed" } }
```

### Every run, step by step

One row per session. Steps of a retry, a failed tool, the model and a tool again, keep their colour.

```tracegram
{ "mark": "sequences", "highlight": "tool! -> model -> tool",
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/claude-code.jsonl" },
  "trace": { "run": "session", "actor": "actor", "name": "name", "start": "start", "end": "end", "failed": "failed" } }
```

### Where the decisive errors are

Which steps of 58 failed Magentic-One runs the annotators blamed: the failed share of each step is the share of runs whose decisive error it was. The web surfer made it in 64% of the runs, the orchestrator's own reasoning in 22%.

```tracegram
{ "mark": "activities", "level": "names",
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/magentic-one.jsonl" },
  "trace": { "run": "task", "step": "step", "parent": "parent", "actor": "actor", "name": "name", "failed": "failed" } }
```

## Comparisons

With `group` in the mapping, the corpus views compare two groups of runs on one diverging scale: orange is more common in the first group, blue in the second. Here GPT-4o and Claude 3.5 Sonnet serve the same 50 customers, four times each.

### Did the model change the paths?

Claude 3.5 Sonnet looks up a reservation straight after the customer's first message in 34% of its runs, GPT-4o in 1%: GPT-4o asks back first.

```tracegram
{ "mark": "icicle", "level": "names", "height": 260,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model" } }
```

### Which tools does each model use?

```tracegram
{ "mark": "activities", "limit": 10,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model" } }
```

### Which steps follow each other more often?

```tracegram
{ "mark": "transitions", "limit": 10,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model" } }
```

### What resolved runs do differently

400 SWE-agent runs, split by whether they resolved their issue. Unresolved runs call the model more often, fail more of their edits, and submit less often.

```tracegram
{ "mark": "activities", "limit": 12,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/swe-agent.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "outcome" } }
```

### Long runs, and what fills them

Click a bin of run lengths: the rows below show the runs in it, with every loop of three or more failing edits kept in colour.

```tracegram
{ "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/swe-agent.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "outcome" },
  "vconcat": [
    { "mark": "distribution", "params": [{ "name": "picked", "select": "click" }], "highlight": { "param": "picked" } },
    { "mark": "sequences", "limit": 24, "filter": { "param": "picked" }, "highlight": "(tool.edit! -> model){3,}" }
  ] }
```

### Every model, the same question

One panel per SWE-agent model, with the navigation commands filtered out.

```tracegram
{ "facet": { "field": "model", "columns": 1 },
  "spec": { "mark": "activities", "limit": 5 },
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/swe-agent.jsonl" },
  "transform": [{ "filter": { "not": { "field": "tool", "oneOf": ["goto", "scroll_up", "scroll_down"] } } }],
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": { "field": "outcome", "order": ["resolved", "unresolved"] } } }
```

## From the research literature

Views that visual analytics systems for agents have proposed, each as one spec. The categories and the mark for each:

| Category | Examples | Mark |
|---|---|---|
| Architecture and control flow | LangGraph Studio, agent design patterns | `diagram` |
| Timeline of one run | trace waterfalls in Langfuse, LangSmith and Phoenix; AgentLens | `timeline` |
| Communication between agents | AGDebugger, AgentLens outline view | `handoffs` |
| Prefix tree of many runs | LifeFlow, EventFlow, AIDE solution trees | `icicle` |
| Variants | process mining variant explorers, InconLens | `variants` |
| Flow | Outflow, Graphectory phase Sankey | `sankey` |
| Transition graph and matrix | directly-follows graphs, AgentDiagnose, TraceView, MatrixWave | `graph`, `transitions` |
| Sequence overview | dotted charts, AGDebugger overview | `sequences` |
| Activity statistics | SeaView, AgentTrails, AIDE package view | `activities` |
| Run statistics | step-count distributions by outcome (TraceProbe) | `distribution` |
| Performance | performance spectrum, span latency | `durations` |
| Embedding | AgentDiagnose t-SNE view, AIDE projection view | `projection` |

### Phases across a corpus

Runs flowing through their first steps, with repetitions collapsed, as in the Phase Sankey of the [Graphectory Viewer](https://arxiv.org/abs/2608.17195).

```tracegram
{ "mark": "sankey", "level": "names", "loops": "fold", "limit": 5, "height": 260,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model" } }
```

### Dotted chart

Every run as a row of events over time, the classic overview of event sequence analysis ([Guo et al.](https://doi.org/10.1109/TVCG.2021.3100413)). These are the Claude Code sessions shorter than an hour.

```tracegram
{ "mark": "sequences", "x": "time",
  "transform": [{ "filter": { "field": "session", "oneOf": ["07b57159", "09d9abe9", "0ca72c0c", "11ef2190", "2965219c", "4130c9a7", "479c5e9f", "4c09dfa9", "674e0f5c", "92833a43", "ba1b4916", "af5c09fc", "da6566ff", "f93127ef"] } }],
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/claude-code.jsonl" },
  "trace": { "run": "session", "actor": "actor", "name": "name", "start": "start", "end": "end", "failed": "failed" } }
```

### Steps per run by group

How long runs are, split by group, as in the step-count distributions of trajectory diagnostics for coding agents ([TraceProbe](https://arxiv.org/abs/2607.06184)).

```tracegram
{ "mark": "distribution",
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model" } }
```

### Where the time goes

The spread of each step's duration, the per-activity view of performance analysis in process mining and of span latency in LLM observability.

```tracegram
{ "mark": "durations", "limit": 12,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/claude-code.jsonl" },
  "trace": { "run": "session", "actor": "actor", "name": "name", "start": "start", "end": "end", "failed": "failed" } }
```

### Similar runs close together

Variants embedded by what they do, like the action embeddings of [AgentDiagnose](https://aclanthology.org/2025.emnlp-demos.15) and the projection view for coding agents of [Wang et al.](https://arxiv.org/abs/2508.12555).

```tracegram
{ "mark": "projection", "level": "names",
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model" } }
```

## Designs

A `diagram` draws a design rather than data: an expression in the [grammar](grammar.md), with choice `|` and repetition `*`, the patterns that runs follow. It is the one view where you write the grammar yourself.

### A design beside its runs

The Magentic-One design: the orchestrator thinks, then hands a step to an agent and thinks again, until it stops. Every one of the 58 runs beside it is a path through it.

```tracegram
{ "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/magentic-one.jsonl" },
  "trace": { "run": "task", "step": "step", "parent": "parent", "actor": "actor", "name": "name", "failed": "failed" },
  "hconcat": [
    { "mark": "diagram", "process": "human -> model+ -> (agent -> model+)* -> agent?", "title": "design" },
    { "mark": "sequences", "limit": 20, "title": "runs" }
  ] }
```

### Prompt chain

Fixed steps, with a check in code between them.

```tracegram
{ "mark": "diagram", "process": "model.outline -> code.check -> model.write" }
```

### Routing

One model picks the specialist that handles the request.

```tracegram
{ "mark": "diagram", "process": "model.route -> (agent.billing | agent.tech | model.answer)" }
```

### Sectioning

Independent parts in parallel, merged by code.

```tracegram
{ "mark": "diagram", "process": "(model.intro || model.method || model.results) -> code.merge" }
```

### Voting

The same question five times in parallel, then a vote.

```tracegram
{ "mark": "diagram", "process": "model.answer[5] -> code.vote" }
```

### Agent loop

The model calls tools, in parallel, until it answers.

```tracegram
{ "mark": "diagram", "process": "(model -> tool[])* -> model" }
```

### Orchestrator and workers

A plan fans out to one worker per task, each with its own context.

```tracegram
{ "mark": "diagram", "process": "model.plan(=> task:text[]) -> agent.worker{ (model -> tool[])* -> model }[] -> model.synthesize" }
```

### Evaluator and optimizer

Draft, then critique and revise until the critique passes.

```tracegram
{ "mark": "diagram", "process": "model.draft -> (model.critique -> model.revise)* -> model.critique" }
```

### Human in the loop

A person may approve each round of tool calls.

```tracegram
{ "mark": "diagram", "process": "(model -> human.approve? -> tool[])* -> model" }
```

### Retrieval

Typed inputs and outputs, shown under each step.

```tracegram
{ "mark": "diagram", "process": "model.plan(=> query:text) -> tool.retrieve(query:text => passage:text[]) -> model.answer(passage:text[] => answer:text)" }
```

### MCP sampling

A tool that asks the client's model for a completion.

```tracegram
{ "mark": "diagram", "process": "model -> tool.summarize{ model } -> model" }
```

### Two designs side by side

```tracegram
{ "hconcat": [
  { "mark": "diagram", "process": "(model -> tool[])* -> model", "title": "single agent" },
  { "mark": "diagram", "process": "model.plan -> agent.worker{ (model -> tool[])* -> model }[] -> model.synthesize", "title": "orchestrator" }
] }
```

## Examples

Complete programs in [`examples/`](https://github.com/sjoerdvink99/tracegram/tree/main/examples), each on the public API and the data above.

| Example | Shows |
|---|---|
| [Trace explorer](https://github.com/sjoerdvink99/tracegram/tree/main/examples/explorer) | a visual analytics tool in TypeScript: variants, a run's diagram and timeline, and transitions, linked by selection |
| [Plain web page](https://github.com/sjoerdvink99/tracegram/blob/main/examples/web/index.html) | the library in one HTML file, with no build step |
| [Regression report](https://github.com/sjoerdvink99/tracegram/tree/main/examples/node) | figures for two models in CI, failing when failures become more common |
| [Grammar](https://github.com/sjoerdvink99/tracegram/blob/main/examples/notebooks/01_grammar.ipynb) | expressions, designs, conformance, sampling and abstraction in a notebook |
| [Traces](https://github.com/sjoerdvink99/tracegram/blob/main/examples/notebooks/02_traces.ipynb) | records to traces, queries, and the tables of a corpus |
| [Model comparison](https://github.com/sjoerdvink99/tracegram/blob/main/examples/notebooks/03_model_comparison.ipynb) | how GPT-4o and Claude 3.5 Sonnet differ on the same customers |
| [Failure triage](https://github.com/sjoerdvink99/tracegram/blob/main/examples/notebooks/04_failure_triage.ipynb) | which steps fail, what happens next, and who made the decisive error |
| [Self-repair](https://github.com/sjoerdvink99/tracegram/blob/main/examples/notebooks/05_self_repair.ipynb) | how Claude Code and SWE-agent recover from a failed step, and which recoveries resolve the issue |
| [Collisions](https://github.com/sjoerdvink99/tracegram/blob/main/examples/notebooks/06_collisions.ipynb) | how Magentic-One runs labelled inter-agent misalignment differ, and parallel steps that collide |
| [Benchmarks](https://github.com/sjoerdvink99/tracegram/tree/main/examples/benchmarks) | compile time, spec size and interaction as a corpus grows, and agreement with pm4py |

Built something with tracegram? [Add it here](contributing.md).
