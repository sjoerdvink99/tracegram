---
hide:
  - navigation
  - toc
---

<div class="hero" markdown>

![tracegram](assets/logo.svg){ .hero-logo }

# tracegram

**A grammar of agent processes.** One small language for what an agent did, what it may do, and what to look for, with views of thousands of runs compiled to [Vega](https://vega.github.io/vega/).

[Get started](quickstart.md){ .md-button .md-button--primary } [Use cases](cases.md){ .md-button } [The grammar](grammar.md){ .md-button } [Playground](playground.md){ .md-button }

</div>

## One syntax, three uses

| | Expression | Is |
|---|---|---|
| **trace** | `human -> model -> tool.book_reservation! -> model -> tool.book_reservation` | what one run did, read from the records your agent logs |
| **design** | `(human -> model -> (tool -> model)*)+ -> (human | tool.transfer_to_human_agents)` | every run a system allows, checked with `conforms` |
| **query** | `tool! -> model -> tool` | a pattern to find, with `find` and `highlight` |

Steps have an actor (`model`, `tool`, `agent`, `human`, `code`) and compose in sequence `->`, in parallel `||`, by choice `|`, by repetition, and by nesting a process inside an agent's step; `!` marks a failure. Here the design of an airline agent sits beside 400 [τ-bench](https://github.com/sierra-research/tau-bench) conversations, 98.75% of which follow it. The [use cases](cases.md) put queries to work.

```tracegram
{ "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed" },
  "hconcat": [
    { "mark": "diagram", "process": "(human -> model -> (tool -> model)*)+ -> (human | tool.transfer_to_human_agents)", "title": "design" },
    { "mark": "sequences", "limit": 16, "title": "runs" }
  ] }
```

## Why a grammar?

Agent logs are lists of spans. They say which steps ran, not what a run means. Every question about agents is about many runs, so it needs three things a list of spans does not give: when two runs are the same, what a run should look like, and what to look for. The grammar gives all three in one syntax.

- **Patterns, not filters.** `(tool.edit! -> model){3,}` is three failed edits in a row; `_ || _!` is two parallel steps of which one failed; `agent{ _* -> tool! -> _* }` is a delegated agent with a failed tool call inside it. Repetition, concurrency, delegation and failure are part of the language.
- **Runs you can count.** Runs are abstracted as expressions, keeping names or only actors and folding loops, so two runs are the same variant exactly when their expressions are equal. Every number in a view is [defined](aggregation.md) over them.
- **One meaning everywhere.** The same expression is a `highlight` in a view, a `find` in Python and TypeScript, and a test with `conforms`, on records from any [standard](standards.md).

More in the [FAQ](faq.md#why-a-grammar-and-not-just-traces).

## Use cases

<div class="grid cards tracegram-features" markdown>

-   **[Where runs go wrong](cases.md#where-runs-go-wrong)**

    `_! -> _*`: in 36 of 58 failed Magentic-One runs the decisive error falls within the first ten steps, and the team works on for most of the run.

-   **[Self-repair](cases.md#self-repair)**

    `tool.edit! -> model -> tool.edit!`: unresolved SWE-agent runs retry a failed edit and fail again twice as often as resolved ones.

-   **[Agents that collide](cases.md#agents-that-collide)**

    `model.plan -> _* -> model.plan`: Magentic-One runs labelled inter-agent misalignment throw away their plan five times as often.

</div>

## Get started

```bash
pip install "tracegram[save]"
npm install tracegram
npx tracegram report ~/.claude/projects/my-project/
```

The report reads your runs as they are, from OpenTelemetry, LangSmith, Langfuse, Inspect AI, provider transcripts or agent trajectories, and writes one page of linked views. Thirteen [views](views.md) draw a design, one run or a corpus, and every spec compiles to plain Vega that renders the same in a browser, a notebook, a paper or CI. See the [gallery](gallery.md), or drop a file into the [playground](playground.md): it never leaves your browser.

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
