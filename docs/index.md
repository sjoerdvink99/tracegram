---
hide:
  - navigation
  - toc
---

<div class="hero" markdown>

![tracegram](assets/logo.svg){ .hero-logo }

# tracegram

**A grammar of agent processes.** Every run of an LLM agent becomes an expression in one small formal grammar, the same grammar that writes down what an agent is designed to do and the patterns to look for. Declarative views count, compare and query those expressions, and compile to [Vega](https://vega.github.io/vega/), so a figure renders the same in a browser, a notebook, a paper or CI.

[Get started](quickstart.md){ .md-button .md-button--primary } [The grammar](grammar.md){ .md-button } [Gallery](gallery.md){ .md-button } [Playground](playground.md){ .md-button }

</div>

## The grammar

An agent process is made of steps. Each step has an actor, and steps compose in sequence or in parallel, repeat, branch, delegate to a nested process, and fail:

<table class="tracegram-bnf">
  <tr><td>process</td><td>:-</td><td><i>seq</i> <span class="meta">(</span> <code>|</code> <i>seq</i> <span class="meta">)</span><sup>*</sup></td></tr>
  <tr><td>seq</td><td>:-</td><td><i>par</i> <span class="meta">(</span> <code>-&gt;</code> <i>par</i> <span class="meta">)</span><sup>*</sup></td></tr>
  <tr><td>par</td><td>:-</td><td><i>term</i> <span class="meta">(</span> <code>||</code> <i>term</i> <span class="meta">)</span><sup>*</sup></td></tr>
  <tr><td>term</td><td>:-</td><td><span class="meta">(</span> <i>step</i> <span class="meta">|</span> <code>(</code> <i>process</i> <code>)</code> <span class="meta">)</span> <i>repeat</i><sup>*</sup></td></tr>
  <tr><td>step</td><td>:-</td><td><i>actor</i> <span class="meta">(</span> <code>.</code> <i>name</i> <span class="meta">)</span><sup>?</sup> <i>sig</i><sup>?</sup> <i>body</i><sup>?</sup> <code>!</code><sup>?</sup></td></tr>
  <tr><td>body</td><td>:-</td><td><code>{</code> <i>process</i> <code>}</code></td></tr>
  <tr><td>actor</td><td>:-</td><td><code>model</code> <span class="meta">|</span> <code>tool</code> <span class="meta">|</span> <code>agent</code> <span class="meta">|</span> <code>human</code> <span class="meta">|</span> <code>code</code> <span class="meta">|</span> <code>_</code></td></tr>
  <tr><td>sig</td><td>:-</td><td><code>(</code> <i>reps</i><sup>?</sup> <span class="meta">(</span> <code>=&gt;</code> <i>reps</i><sup>?</sup> <span class="meta">)</span><sup>?</sup> <code>)</code></td></tr>
  <tr><td>reps</td><td>:-</td><td><i>rep</i> <span class="meta">(</span> <code>,</code> <i>rep</i> <span class="meta">)</span><sup>*</sup></td></tr>
  <tr><td>rep</td><td>:-</td><td><i>role</i> <span class="meta">(</span> <code>:</code> <i>medium</i> <span class="meta">)</span><sup>?</sup> <code>[]</code><sup>?</sup></td></tr>
  <tr><td>repeat</td><td>:-</td><td><code>*</code> <span class="meta">|</span> <code>+</code> <span class="meta">|</span> <code>?</code> <span class="meta">|</span> <code>{</code> <i>n</i> <span class="meta">(</span> <code>,</code> <i>m</i><sup>?</sup> <span class="meta">)</span><sup>?</sup> <code>}</code> <span class="meta">|</span> <code>[</code> <span class="meta">(</span> <i>n</i> <span class="meta">(</span> <code>,</code> <i>m</i><sup>?</sup> <span class="meta">)</span><sup>?</sup> <span class="meta">)</span><sup>?</sup> <code>]</code></td></tr>
</table>

A *name*, *role* or *medium* is an identifier, and *n* ≤ *m* are counts. This is an orchestrator that plans tasks, hands each to a worker with its own tool loop, and synthesizes the results:

```text
model.plan(=> task:text[]) -> agent.worker{ (model -> tool[])* -> model }[] -> model.synthesize
```

```tracegram
{ "mark": "diagram", "process": "model.plan(=> task:text[]) -> agent.worker{ (model -> tool[])* -> model }[] -> model.synthesize" }
```

| | Written | Means |
|---|---|---|
| step | `model`, `tool.search`, `human.approve` | an actor, optionally named: `model`, `tool`, `agent`, `human` or `code` |
| sequence | `model -> tool` | one after the other |
| parallel | `tool.read || tool.grep` | at the same time |
| choice | `agent.billing | agent.tech` | one of them |
| repeat | `(model -> tool){2,5}`, `*`, `+`, `?` | the same process again |
| fan-out | `agent.worker[]` | parallel copies, one per item |
| context | `agent.worker{ model -> tool }` | a process inside a step |
| failure | `tool.edit!` | the step failed |
| signature | `model.plan(=> task:text[])` | what goes in and comes out |

## A grammar of processes, not of graphics

Vega-Lite is a grammar of graphics: its sentences are charts, built from marks, encodings and scales. tracegram is a grammar of agent processes: its sentences are runs, designs and queries, built from steps and how they compose. Its views are not a second grammar but a fixed vocabulary of thirteen, each a defined aggregation of the expressions, with the layout chosen for you so that linked views always agree. Vega does the drawing.

| | Vega-Lite | tracegram |
|---|---|---|
| The grammar describes | a chart | what an agent did, may do, or should not do |
| You declare | how fields map to visual channels | how records map to runs, how runs are abstracted, and which view to draw |
| Every number is | an aggregate of table rows | an aggregate of runs, with a unit and a definition |
| Compiles to | Vega | Vega |

For a chart the views do not offer, draw a corpus's [tables](tables.md) with Vega-Lite, Altair or pandas.

## One syntax, three uses

### A trace: what happened

You never write a trace. A view reads the records your agent logs and maps their fields to the grammar with `trace`. These are records of a [Magentic-One](https://www.microsoft.com/en-us/research/articles/magentic-one-a-generalist-multi-agent-system-for-solving-complex-tasks/) team at work, where each reply of a sub-agent names the delegation it answers:

```json
{"task":"43","step":3,"actor":"agent","name":"WebSurfer"}
{"task":"43","step":4,"actor":"model","parent":3}
{"task":"43","step":10,"actor":"agent","name":"Assistant","failed":true}
```

```json
"trace": { "run": "task", "step": "step", "parent": "parent", "actor": "actor", "name": "name", "failed": "failed" }
```

The run becomes one expression. Children form a context, and the failed step is the decisive error the [Who&When](https://huggingface.co/datasets/Kevin355/Who_and_When) annotators found:

```text
human -> model -> model -> agent.WebSurfer{ model } -> model -> agent.WebSurfer{ model } -> model -> model -> agent.Assistant{ model }! -> model -> model -> model -> model.stop
```

```tracegram
{ "mark": "handoffs",
  "transform": [{ "filter": { "field": "task", "equal": "43" } }],
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/magentic-one.jsonl" },
  "trace": { "run": "task", "step": "step", "parent": "parent", "actor": "actor", "name": "name", "failed": "failed" } }
```

### A design: what may happen

An airline agent talks with a customer, calls tools between its replies, and ends with the customer or a hand-over to a person. Drawn beside 400 [τ-bench](https://github.com/sierra-research/tau-bench) conversations, 98.75% of the runs are a path through it:

```tracegram
{ "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed" },
  "hconcat": [
    { "mark": "diagram", "process": "(human -> model -> (tool -> model)*)+ -> (human | tool.transfer_to_human_agents)", "title": "design" },
    { "mark": "sequences", "limit": 16, "title": "runs" }
  ] }
```

### A query: what to look for

A failed tool call, the model, then a tool again: a retry. As a `highlight`, the query fills every prefix of the runs with the share that retries:

```tracegram
{ "mark": "icicle", "level": "names", "height": 260, "highlight": "tool! -> model -> tool",
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed" } }
```

In Python, `tracegram.conforms(run, design)` tests a run against a design, and `tracegram.find(run, query)` returns the steps of every match.

## Many runs, one figure

Because every run is an expression, runs can be made coarser before they are counted: rename steps into categories, keep less of each step, fold loops however often they ran. These are 400 [SWE-agent](https://swe-agent.com) runs on real GitHub issues, with their commands renamed into five categories and loops folded. Orange is more common in resolved runs, blue in unresolved ones: resolved runs more often open with a loop of edits and test in their first steps.

```tracegram
{ "mark": "sankey", "level": "names", "loops": "fold", "limit": 5, "height": 260,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/swe-agent.jsonl" },
  "trace": { "run": "run", "actor": "actor", "failed": "failed", "group": { "field": "outcome", "order": ["resolved", "unresolved"] },
             "name": { "field": "tool", "map": { "open": "look", "goto": "look", "scroll_up": "look", "scroll_down": "look", "cat": "look", "ls": "look",
                                                 "search_dir": "search", "search_file": "search", "find_file": "search", "find": "search", "grep": "search",
                                                 "create": "edit", "rm": "edit", "python": "test", "bash": "test" } } } }
```

Every number in a view is defined over the expressions: which part of each run it reads, and in what unit it counts. [Aggregation →](aggregation.md)

## From records to figure

| Step | In the spec | Done by |
|---|---|---|
| Read the records | `data`, `transform` | tracegram |
| Map each run to a trace | `trace` | tracegram |
| Abstract the traces | `level`, `loops` | tracegram |
| Read, count, rank and fold | `mark`, `count`, `limit` | Vega |
| Lay out, draw and interact | `params`, `highlight`, `filter` | Vega |

The compiled spec is plain Vega with the corpus inside as [tables](tables.md). Clicks and level switches recount in the Vega dataflow, and the spec opens unchanged in the [Vega Editor](https://vega.github.io/editor/). [Compiling to Vega →](vega.md)

<div class="grid cards tracegram-features" markdown>

-   **Your data, as it is**

    Your own records, mapped field by field, or OpenTelemetry, LangSmith, Langfuse, Inspect AI, provider transcripts and agent trajectories, read with no mapping. [Data →](data.md) · [Standards →](standards.md)

-   **Thirteen views**

    Diagrams, timelines, hand-offs, icicles, variants, process graphs, Sankeys, transition matrices, activities, sequences, distributions, durations and projections, linked by selection. [Views →](views.md)

-   **A report in one command**

    `npx tracegram report logs/` writes one page of linked views of any corpus, and `npx tracegram report a.eval b.eval` compares two. [Quickstart →](quickstart.md)

-   **Try it in your browser**

    Drop a file of your own runs into the playground. It is read in the browser and never leaves it. [Playground →](playground.md)

-   **Figures for papers**

    `chart.save("figure.pdf")` in Python, `tracegram view.json -o figure.pdf` on the command line: the same compiled Vega, the same figure. [Quickstart →](quickstart.md#figures-for-papers)

-   **Tables underneath**

    A corpus is six tables, for Vega, pandas or your own charts. [Tables →](tables.md)

-   **Your agent can use it**

    An Agent Skill teaches Claude Code and other agents to report on, compare and draw your runs, headless. [Quickstart →](quickstart.md#with-an-agent)

</div>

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
