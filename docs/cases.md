# Use cases

Three questions people ask of agents today, each answered on public runs of real agents. In each, the behaviour is written once as an expression in the [grammar](grammar.md), and that expression is what the view counts, highlights or compares.

| Question | Written as | Data |
|---|---|---|
| [Where do runs go wrong?](#where-runs-go-wrong) | `_! -> _*`: a failure and everything after it | Magentic-One, τ-bench |
| [Do agents repair themselves?](#self-repair) | `tool.edit! -> model -> tool.edit`: a failed step, then the same step again | Claude Code, SWE-agent |
| [Where do agents collide?](#agents-that-collide) | `model.plan -> _* -> model.plan`: a plan thrown away | Magentic-One with MAST labels |

## Where runs go wrong

### Who made the decisive error, and when

58 Magentic-One runs that failed a task, each with the step that the [Who&When](https://huggingface.co/datasets/Kevin355/Who_and_When) annotators found decided the failure. The query `_! -> _*` matches that step and everything after it. The web surfer made the decisive error in 37 runs and the orchestrator's own reasoning in 13. In 36 of the 58 runs the error falls within the first ten steps, and 71% of all steps come after it: the team keeps working on a run that is already lost.

```tracegram
{ "mark": "sequences", "highlight": "_! -> _*", "limit": 20,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/magentic-one.jsonl" },
  "trace": { "run": "task", "step": "step", "parent": "parent", "actor": "actor", "name": "name", "failed": "failed" } }
```

### What failing runs do differently

400 τ-bench conversations, split by whether the airline agent did the customer's task. Failing conversations search for flights far more often (48% against 20% of runs), and hand over to a person far less often (14% against 45%): the passing runs know when to stop.

```tracegram
{ "mark": "activities", "limit": 8,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": { "field": "outcome", "order": ["fail", "pass"] } } }
```

In Python, `find` lists every match of a query, so the decisive errors are one line:

```python
team = tracegram.Corpus(tracegram.read("magentic-one.jsonl", {"run": "task", "step": "step", "parent": "parent", "actor": "actor", "name": "name", "failed": "failed"}))
team.find("_!")["match"].value_counts()
```

## Self-repair

A step fails, and the agent recovers. Whether it recovers well is a question of what comes between the failure and the retry, and that is a pattern in the grammar.

### Reading before editing again

Claude Code refuses to edit a file it has not read. In 28 sessions, 25 edits or writes failed; 12 of them were repaired by reading the file and editing again. The highlight finds that repair in 7 sessions, among 9,000 steps:

```tracegram
{ "mark": "sequences", "highlight": "(tool.Edit! | tool.Write!) -> model -> tool.Read -> model -> (tool.Edit | tool.Write)",
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/claude-code.jsonl" },
  "trace": { "run": "session", "actor": "actor", "name": "name", "start": "start", "end": "end", "failed": "failed" } }
```

### Retrying the same thing

400 SWE-agent runs, with their commands renamed into five kinds and only the tool steps kept (and the first record, which holds the outcome). Blue is more common in unresolved runs. A failed edit followed by another failed edit is the strongest difference: unresolved runs retry a failed edit at once in 48% of runs and fail again in 32%, resolved ones in 26% and 15%. Resolved runs more often look at the code before editing again, and submit more often.

```tracegram
{ "mark": "transitions",
  "transform": [{ "filter": { "or": [{ "field": "actor", "equal": "tool" }, { "field": "outcome", "valid": true }] } }],
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/swe-agent.jsonl" },
  "trace": { "run": "run", "actor": "actor", "failed": "failed", "group": { "field": "outcome", "order": ["resolved", "unresolved"] },
             "name": { "field": "tool", "map": { "open": "look", "goto": "look", "scroll_up": "look", "scroll_down": "look", "cat": "look", "ls": "look",
                                                 "search_dir": "search", "search_file": "search", "find_file": "search", "find": "search", "grep": "search",
                                                 "create": "edit", "rm": "edit", "python": "test", "bash": "test" } } } }
```

The same comparison as numbers, one query per behaviour, with the view's `trace` as `mapping`:

```python
runs = tracegram.read("swe-agent.jsonl", mapping)
resolved = tracegram.Corpus([run for run in runs if run.meta["group"] == "resolved"])
unresolved = tracegram.Corpus([run for run in runs if run.meta["group"] == "unresolved"])
tracegram.Diff(resolved, unresolved, labels=("resolved", "unresolved"), queries={
    "retries a failed edit": "tool.edit! -> model -> tool.edit",
    "fails the retry too": "tool.edit! -> model -> tool.edit!",
    "looks before editing again": "tool.edit! -> model -> tool.look -> model -> tool.edit",
}).metrics()
```

## Agents that collide

In a team of agents, many failures sit between the agents: one asks for what another cannot give, they repeat each other, or the plan is thrown away and started again. [MAST](https://arxiv.org/abs/2503.13657) calls this inter-agent misalignment. These are 158 Magentic-One runs on GAIA from its dataset, [MAD](https://huggingface.co/datasets/mcemri/MAD), each labelled by MAST's LLM judge; 93 are misaligned. Each step is an agent's turn: the orchestrator's plans and answer are `model` steps, and every turn of another agent is an `agent` step, failed when it reports an error.

### One collision

Every call to the terminal fails. Three scripts exit with an error, and four times the orchestrator writes the command into its own message instead of a code block, so the terminal answers that it found no code to run. After three plans, the run ends with an answer the script was never run for:

```tracegram
{ "mark": "handoffs",
  "transform": [{ "filter": { "field": "run", "equal": "3" } }],
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/mast.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "name", "failed": "failed" } }
```

### Across the corpus

`model.plan -> _* -> model.plan` matches a run whose orchestrator threw away its plan. Misaligned runs do so in 71% of runs (66 of 93), aligned ones in 14%. They send the web surfer out six or more times in a row in 56% against 14%, and take a median of 24 steps against 7:

```tracegram
{ "mark": "sequences", "limit": 24, "highlight": "model.plan -> _* -> model.plan",
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/mast.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "name", "failed": "failed", "group": { "field": "alignment", "order": ["misaligned", "aligned"] } } }
```

Collisions between steps that ran at the same time are a query too. `_ || _!` finds parallel steps of which one failed; in the timed Claude Code sessions it finds three, such as `tool.Bash || tool.Bash!`:

```python
sessions = tracegram.Corpus(tracegram.read("claude-code.jsonl", {"run": "session", "actor": "actor", "name": "name", "start": "start", "end": "end", "failed": "failed"}))
sessions.find("_ || _!")
```

## Why this needs a grammar

Each answer above is one expression, and the expression is the definition. `_! -> _*` says what "after the decisive error" means, `tool.edit! -> model -> tool.edit!` what a failed retry is, `model.plan -> _* -> model.plan` what a thrown-away plan is. The same expression is a `highlight` in a view, a `find` or `where` in Python and TypeScript, and a column of `Diff.metrics()`, and it means the same on records from any [standard](standards.md). A list of spans can say that a step failed, but not that it failed, was retried and failed again, or that two steps ran at once and one of them failed. See the [FAQ](faq.md#why-a-grammar-and-not-just-traces).
