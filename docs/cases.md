# Use cases

Five questions people ask of agents today, each answered on public runs of real agents. The behaviour is written once in the [grammar](grammar.md), as a query to find or a policy to check, and every number below is recomputed from `docs/assets` by the test suite.

| Question | Written as | Data | Finding |
|---|---|---|---|
| [Where do runs go wrong?](#where-runs-go-wrong) | `_! -> ...` | Magentic-One, τ-bench | the decisive error comes early; the team works on for 71% of the run |
| [Is my agent stuck, and does it recover?](#stuck-and-recovering) | `tool.$x! -> model -> tool.$x!` | SWE-agent, Claude Code | unresolved runs repeat a failing command twice as often |
| [Do my agents collide?](#agents-that-collide) | `model.plan -> ... -> model.plan`, `no tool@$f with tool.Edit@$f` | MAST, Claude Code | misaligned teams throw away their plan five times as often |
| [Does my agent act without asking?](#acting-without-asking) | `no ⟨change⟩ -> ~human* -> ⟨change⟩` | τ-bench | runs that change a booking twice without asking pass 20% of the time, others 50% |
| [Did the new version change how it behaves?](#a-new-version) | `human -> model -> human -> ...` | τ-bench | one model asks the customer first in 99% of runs, the other in 64% |

What `!` means comes from each dataset:

| Data | A step is failed (`!`) when |
|---|---|
| Magentic-One ([Who&When](https://huggingface.co/datasets/Kevin355/Who_and_When)) | annotators found it decided the failure of the run |
| MAST ([MAD](https://huggingface.co/datasets/mcemri/MAD)) | the agent reports an error in its turn |
| τ-bench, SWE-agent, Claude Code | the tool returned an error |

## Where runs go wrong

58 Magentic-One runs that failed a task, each with the step that decided the failure. `_! -> ...` matches that step and everything after it. The web surfer made the decisive error in 37 runs and the orchestrator's own reasoning in 13. In 36 of the 58 runs it falls within the first ten turns after the task, and 71% of all steps come after it: the team keeps working on a run that is already lost.

```tracegram
{ "mark": "sequences", "highlight": "_! -> ...", "limit": 20,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/magentic-one.jsonl" },
  "trace": { "run": "task", "step": "step", "parent": "parent", "actor": "actor", "name": "name", "failed": "failed" } }
```

The same question on 400 τ-bench conversations, split by whether the airline agent did the customer's task. Failing conversations search for direct flights far more often (48% against 20% of runs) and hand over to a person far less often (14% against 45%): the passing runs know when to stop.

```tracegram
{ "mark": "activities", "limit": 8,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": { "field": "outcome", "order": ["fail", "pass"] } } }
```

On your own runs: `tracegram report <runs> --policy "no _!"` puts the runs with a failure first.

## Stuck and recovering

An agent that fails and calls the same thing again is the most reported complaint about coding agents ([Claude Code](https://github.com/anthropics/claude-code/issues/19699), [LangGraph](https://github.com/langchain-ai/langgraph/issues/6731)). Loop detectors with fixed thresholds stop agents that are polling on purpose. A query says exactly which loop is meant: `tool.$x! -> model -> tool.$x!` is the same tool failing twice in a row, whatever its name, because `$x` stands for one name throughout the query.

400 SWE-agent runs, with their commands renamed into five kinds: unresolved runs repeat a failing command at once in 40% of runs (130 of 328), resolved ones in 21% (15 of 72). A failed edit is retried at once in 48% against 26% of runs, and fails again in 32% against 15%. Resolved runs more often look at the code before editing again (11% against 8%). Blue is more common in unresolved runs:

```tracegram
{ "mark": "transitions",
  "transform": [{ "filter": { "or": [{ "field": "actor", "equal": "tool" }, { "field": "outcome", "valid": true }] } }],
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/swe-agent.jsonl" },
  "trace": { "run": "run", "actor": "actor", "failed": "failed", "group": { "field": "outcome", "order": ["resolved", "unresolved"] },
             "name": { "field": "tool", "map": { "open": "look", "goto": "look", "scroll_up": "look", "scroll_down": "look", "cat": "look", "ls": "look",
                                                 "search_dir": "search", "search_file": "search", "find_file": "search", "find": "search", "grep": "search",
                                                 "create": "edit", "rm": "edit", "python": "test", "bash": "test" } } } }
```

Claude Code refuses to edit a file it has not read. In 28 sessions, 15 repeat a failing tool at once. 25 edits or writes failed, in 14 sessions; 12 were repaired by reading and editing again. With `@$f` the read must be of the file that failed: that repair happens 6 times, in 3 sessions.

```tracegram
{ "mark": "sequences", "highlight": "tool.Edit@$f! -> model -> tool.Read@$f -> model -> tool.Edit@$f",
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/claude-code.jsonl" },
  "trace": { "run": "session", "actor": "actor", "name": "name", "resource": "file", "start": "start", "end": "end", "failed": "failed" } }
```

In Python, one query per behaviour, with the view's `trace` as `mapping`:

```python
runs = tracegram.read("swe-agent.jsonl", mapping)
resolved = tracegram.Corpus([run for run in runs if run.meta["group"] == "resolved"])
unresolved = tracegram.Corpus([run for run in runs if run.meta["group"] == "unresolved"])
tracegram.Diff(resolved, unresolved, labels=("resolved", "unresolved"), queries={
    "repeats a failing command": "tool.$x! -> model -> tool.$x!",
    "fails the retry of an edit": "tool.edit! -> model -> tool.edit!",
    "looks before editing again": "tool.edit! -> model -> tool.look -> model -> tool.edit",
}).metrics()
```

On your own runs: `/tracegram:sessions` in Claude Code counts these loops in your sessions.

## Agents that collide

In a team of agents, many failures sit between the agents: one asks for what another cannot give, they repeat each other, or the plan is thrown away and started again. [MAST](https://arxiv.org/abs/2503.13657) calls this inter-agent misalignment. These are 158 Magentic-One runs on GAIA from its dataset, [MAD](https://huggingface.co/datasets/mcemri/MAD), each labelled by MAST's LLM judge; 93 are misaligned. The orchestrator's plans and answer are `model` steps; every turn of another agent is an `agent` step.

`model.plan -> ... -> model.plan` matches a run whose orchestrator threw away its plan. Misaligned runs do so in 71% of runs (66 of 93), aligned ones in 14% (9 of 65). They send the web surfer out six or more times in a row in 56% against 14%, and take a median of 24 steps against 7:

```tracegram
{ "mark": "sequences", "limit": 24, "highlight": "model.plan -> ... -> model.plan",
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/mast.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "name", "failed": "failed", "group": { "field": "alignment", "order": ["misaligned", "aligned"] } } }
```

One of those runs: every call to the terminal fails, and after three plans the run ends with an answer the script was never run for.

```tracegram
{ "mark": "handoffs",
  "transform": [{ "filter": { "field": "run", "equal": "3" } }],
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/mast.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "name", "failed": "failed" } }
```

Agents also collide on files. Sub-agents that edit one file at the same time overwrite each other ([Claude Code](https://github.com/anthropics/claude-code/issues/47905), [LangGraph](https://github.com/langchain-ai/langgraph/issues/9712)). The rule `no tool@$f with tool.Edit@$f` says that no step touches a file while another step edits it at the same time; `with` means neither step comes before the other. The public Claude Code sessions break it in none of 28 sessions, and `_ || _!` finds three parallel steps of which one failed, such as `tool.Bash || tool.Bash!`. The design below breaks it, because two workers edit `app.ts` at once:

```tracegram
{ "mark": "diagram", "process": "model.plan -> (agent.a{ tool.Read@\"app.ts\" -> tool.Edit@\"app.ts\" } || agent.b{ tool.Edit@\"app.ts\" }) -> model" }
```

On your own runs: `tracegram check ~/.claude/projects/<project> --policy 'no tool@$f with tool.Edit@$f'`.

## Acting without asking

The τ-bench airline agent must list what it will change and get the customer's yes before it books, cancels or changes a reservation. A run that makes a second change with no customer turn since the first has not asked for it. As a policy, where `~human` is any step that is not the customer:

```python
names = ["book_reservation", "cancel_reservation", "update_reservation_flights",
         "update_reservation_baggages", "update_reservation_passengers", "send_certificate"]
change = "(" + " | ".join(f"tool.{name}" for name in names) + ")"
runs.check(f"no {change} -> ~human* -> {change}")
```

79 of 400 runs break the policy: 35 of GPT-4o's and 44 of Claude 3.5 Sonnet's. They pass the task in 20% of runs, the others in 50%:

```tracegram
{ "mark": "sequences", "limit": 30,
  "policy": "no (tool.book_reservation | tool.cancel_reservation | tool.update_reservation_flights | tool.update_reservation_baggages | tool.update_reservation_passengers | tool.send_certificate) -> ~human* -> (tool.book_reservation | tool.cancel_reservation | tool.update_reservation_flights | tool.update_reservation_baggages | tool.update_reservation_passengers | tool.send_certificate)",
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": { "field": "outcome", "order": ["fail", "pass"] } } }
```

The same policy runs in three places. `tracegram check` counts the runs that break it, `"policy"` on a view marks their steps, and `tracegram guard` asks you before a Claude Code tool call that would break it (see [Your own runs](local.md#guard-a-session)).

## A new version

Two models serve the same 50 customers, four times each. A design that ends in `...` tests how runs start. GPT-4o asks the customer first in 99% of runs (`human -> model -> human -> ...`), Claude 3.5 Sonnet in 64%. Claude 3.5 Sonnet looks up a reservation straight away in 34% of runs (`human -> model -> tool.get_reservation_details -> ...`), GPT-4o in 1%.

```tracegram
{ "mark": "icicle", "level": "names", "height": 300,
  "data": { "url": "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/tau-bench.jsonl" },
  "trace": { "run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model" } }
```

In CI, a design or a rule is a test of behaviour. `tracegram check` exits with 1 when a run breaks the policy, so a release that stops asking first fails the build:

```yaml
- run: npx tracegram check logs/ --policy "human -> model -> human -> ..."
```

## Why this needs a grammar

Each answer above is one expression, and the expression is the definition. `_! -> ...` says what "after the decisive error" means, `tool.$x! -> model -> tool.$x!` what a repeated failure is, `no tool@$f with tool.Edit@$f` what a collision on a file is. The same expression is a `highlight` or a `policy` in a view, a `find` or `check` in Python and TypeScript, a column of `Diff.metrics()`, a CI check and a guard on a live session. It means the same on records from any [standard](standards.md). A list of spans can say that a step failed, but not that it failed, was retried and failed again, or that two steps touched one file at the same time. See the [FAQ](faq.md#why-a-grammar-and-not-just-traces).
