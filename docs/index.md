---
hide:
  - navigation
  - toc
---

<div class="hero" markdown>

![tracegram](assets/logo.svg){ .hero-logo }

# tracegram

**A grammar of agent processes.** One small language for what an agent did, what it may do, and what to look for: drawn as views of thousands of runs compiled to [Vega](https://vega.github.io/vega/), checked in CI, and guarded while the agent runs.

[Get started](quickstart.md){ .md-button .md-button--primary } [Your own runs](local.md){ .md-button } [Use cases](cases.md){ .md-button } [The grammar](grammar.md){ .md-button } [Playground](playground.md){ .md-button }

</div>

## One syntax, four uses

| | Expression | Is |
|---|---|---|
| **trace** | `human -> model -> tool.book_reservation! -> model -> tool.book_reservation` | what one run did, read from the records your agent logs |
| **design** | `(human -> model -> (tool -> model)*)+ -> (human | tool.transfer_to_human_agents)` | every run a system allows, checked with `conforms` |
| **query** | `tool! -> model -> tool` | a pattern to find, with `find` and `highlight` |
| **policy** | `every tool.cancel_reservation after human & no tool@$f with tool.Edit@$f` | what every run must keep, with `check`, in CI and before each tool call |

Steps have an actor (`model`, `tool`, `agent`, `human`, `code`) and compose in sequence `->`, in parallel `||`, by choice `|`, by repetition, and by nesting a process inside an agent's step; `!` marks a failure and `@` the file a step touched. Here the design of an airline agent sits beside 400 [τ-bench](https://github.com/sierra-research/tau-bench) conversations, 98.75% of which follow it. The [use cases](cases.md) put queries to work.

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

- **Patterns, not filters.** `tool.$x! -> model -> tool.$x!` is one tool failing twice in a row; `_ || _!` is two parallel steps of which one failed; `agent{ ... -> tool! -> ... }` is a delegated agent with a failed tool call inside it. Repetition, concurrency, delegation and failure are part of the language.
- **Runs you can count.** Runs are abstracted as expressions, keeping names or only actors and folding loops, so two runs are the same variant exactly when their expressions are equal. Every number in a view is [defined](aggregation.md) over them.
- **One meaning everywhere.** The same expression is a `highlight` or a `policy` in a view, a `find` or `check` in Python and TypeScript, a test in CI and a guard on a live Claude Code session, on records from any [standard](standards.md).

More in the [FAQ](faq.md#why-a-grammar-and-not-just-traces).

## Use cases

<div class="grid cards tracegram-features" markdown>

-   **[Where runs go wrong](cases.md#where-runs-go-wrong)**

    `_! -> ...`: in 36 of 58 failed Magentic-One runs the decisive error falls within the first ten turns, and the team works on for 71% of the run.

-   **[Stuck and recovering](cases.md#stuck-and-recovering)**

    `tool.$x! -> model -> tool.$x!`: unresolved SWE-agent runs repeat a failing command at once twice as often as resolved ones.

-   **[Agents that collide](cases.md#agents-that-collide)**

    `model.plan -> ... -> model.plan`: Magentic-One runs labelled inter-agent misalignment throw away their plan five times as often.

-   **[Acting without asking](cases.md#acting-without-asking)**

    A policy on τ-bench: runs that change a booking twice without asking the customer pass 20% of the time, the others 50%.

</div>

## Get started

```bash
pip install "tracegram[save]"
npm install tracegram
npx tracegram report ~/.claude/projects/my-project/ --open
```

[Your own runs](local.md) shows how to look at your Claude Code sessions, check them against a policy, and guard a session while it runs.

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
