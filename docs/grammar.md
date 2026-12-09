# Grammar

An expression describes an agent process: what happened in one run, or what may happen in any run. The grammar has steps, three ways to compose them, two ways to repeat them, and contexts that nest a process inside a step. A policy joins expressions and rules into what a run must do.

<table class="tracegram-bnf">
  <tr><td>policy</td><td>:-</td><td><i>clause</i> <span class="meta">(</span> <code>&amp;</code> <i>clause</i> <span class="meta">)</span><sup>*</sup></td></tr>
  <tr><td>clause</td><td>:-</td><td><i>process</i> <span class="meta">|</span> <code>no</code> <i>process</i> <span class="meta">|</span> <span class="meta">(</span> <code>every</code> <span class="meta">|</span> <code>no</code> <span class="meta">)</span> <i>step</i> <span class="meta">(</span> <code>after</code> <span class="meta">|</span> <code>before</code> <span class="meta">|</span> <code>with</code> <span class="meta">)</span> <i>step</i></td></tr>
  <tr><td>process</td><td>:-</td><td><i>term</i> <span class="meta">(</span> <code>-&gt;</code> <i>term</i> <span class="meta">)</span><sup>*</sup> <span class="meta">|</span> <i>term</i> <span class="meta">(</span> <code>||</code> <i>term</i> <span class="meta">)</span><sup>*</sup> <span class="meta">|</span> <i>term</i> <span class="meta">(</span> <code>|</code> <i>term</i> <span class="meta">)</span><sup>*</sup></td></tr>
  <tr><td>term</td><td>:-</td><td><code>...</code> <span class="meta">|</span> <span class="meta">(</span> <i>step</i> <span class="meta">|</span> <code>(</code> <i>process</i> <code>)</code> <span class="meta">)</span> <i>repeat</i><sup>*</sup></td></tr>
  <tr><td>step</td><td>:-</td><td><code>~</code><sup>?</sup> <i>actor</i> <span class="meta">(</span> <code>.</code> <i>name</i> <span class="meta">)</span><sup>?</sup> <span class="meta">(</span> <code>@</code> <i>key</i> <span class="meta">)</span><sup>?</sup> <i>sig</i><sup>?</sup> <i>body</i><sup>?</sup> <code>!</code><sup>?</sup></td></tr>
  <tr><td>actor</td><td>:-</td><td><code>model</code> <span class="meta">|</span> <code>tool</code> <span class="meta">|</span> <code>agent</code> <span class="meta">|</span> <code>human</code> <span class="meta">|</span> <code>code</code> <span class="meta">|</span> <code>_</code></td></tr>
  <tr><td>key</td><td>:-</td><td><i>name</i> <span class="meta">|</span> <i>string</i> <span class="meta">|</span> <code>$</code> <i>name</i></td></tr>
  <tr><td>body</td><td>:-</td><td><code>{</code> <i>process</i> <code>}</code></td></tr>
  <tr><td>sig</td><td>:-</td><td><code>(</code> <i>reps</i><sup>?</sup> <span class="meta">(</span> <code>=&gt;</code> <i>reps</i><sup>?</sup> <span class="meta">)</span><sup>?</sup> <code>)</code></td></tr>
  <tr><td>reps</td><td>:-</td><td><i>rep</i> <span class="meta">(</span> <code>,</code> <i>rep</i> <span class="meta">)</span><sup>*</sup></td></tr>
  <tr><td>rep</td><td>:-</td><td><i>role</i> <span class="meta">(</span> <code>:</code> <i>medium</i> <span class="meta">)</span><sup>?</sup> <code>[]</code><sup>?</sup></td></tr>
  <tr><td>repeat</td><td>:-</td><td><code>*</code> <span class="meta">|</span> <code>+</code> <span class="meta">|</span> <code>?</code> <span class="meta">|</span> <code>{</code> <i>n</i> <span class="meta">(</span> <code>,</code> <i>m</i><sup>?</sup> <span class="meta">)</span><sup>?</sup> <code>}</code> <span class="meta">|</span> <code>[</code> <span class="meta">(</span> <i>n</i> <span class="meta">(</span> <code>,</code> <i>m</i><sup>?</sup> <span class="meta">)</span><sup>?</sup> <span class="meta">)</span><sup>?</sup> <code>]</code></td></tr>
</table>

Terminals are set in `code`. A *name*, *role* or *medium* is an identifier (letters, digits and `_`, not starting with a digit), a *string* is double-quoted as in JSON, and *n* ≤ *m* are counts. The sections below say what each construct means.

## Steps

A step is one thing an agent did. Its actor says what kind of thing:

| Actor | Is | Example |
|---|---|---|
| `model` | one inference | `model.plan` |
| `tool` | an action the model chose | `tool.search` |
| `agent` | a delegated process with its own context | `agent.worker{ model -> tool }` |
| `human` | input, approval or feedback | `human.approve` |
| `code` | deterministic harness logic | `code.check` |

Only the actor is required. A name says which one, `@` the resource it touched, such as a file, `!` that it failed, a signature what went in and came out, and a body `{ … }` the process that ran in the step's own context:

```text
tool.Edit@"src/app.ts"!
tool.search(query:text => hit:doc[])!
```

```tracegram
{ "mark": "diagram", "process": "human.ask -> model.plan(=> query:text) -> tool.search(query:text => hit:doc[])! -> agent.writer{ model -> tool.draft } -> human.approve" }
```

## Composition

| | Written | Means |
|---|---|---|
| sequence | `model -> tool` | one after the other |
| parallel | `tool.read || tool.grep` | at the same time |
| choice | `agent.billing | agent.tech` | one of them |

A process joins its terms with one operator. To combine two, write parentheses: `model -> (tool.read || tool.grep)`. A router picks one specialist; sections run in parallel and are merged by code:

```tracegram
{ "hconcat": [
  { "mark": "diagram", "process": "model.route -> (agent.billing | agent.tech | model.answer)", "title": "routing" },
  { "mark": "diagram", "process": "(model.intro || model.method || model.results) -> code.merge", "title": "sectioning" }
] }
```

## Repetition

Any process repeats, in sequence with `{m,n}` or as parallel copies with `[m,n]`. Leave out the upper bound for no limit:

| Written | Means |
|---|---|
| `(model -> tool){2,5}` | two to five times, one after the other |
| `model.answer[5]` | five copies at the same time |
| `a*`, `a+`, `a?` | `a{0,}`, `a{1,}`, `a{0,1}`: any number, at least one, optional |
| `a{n}`, `a[n]` | exactly `n` times, exactly `n` copies |
| `a[]` | `a[0,]`: one copy per item |

The agent loop calls tools, any number in parallel, until the model answers. Voting asks the same question five times at once:

```tracegram
{ "hconcat": [
  { "mark": "diagram", "process": "(model -> tool[])* -> model", "title": "agent loop" },
  { "mark": "diagram", "process": "model.answer[5] -> code.vote", "title": "voting" }
] }
```

## Nesting

A body runs a whole process inside one step. Fan-out and nesting together give the orchestrator: one worker per task, each with its own tool loop.

```tracegram
{ "mark": "diagram", "process": "model.plan(=> task:text[]) -> agent.worker{ (model -> tool[])* -> model }[] -> model.synthesize" }
```

## Patterns

Designs and queries may leave things open:

| Written | Matches |
|---|---|
| `_` | any one step, with its body |
| `...` | any process, also none: steps, parallel blocks, nested agents |
| `~tool.delete` | any one step that `tool.delete` does not match |
| `tool.$x`, `tool@$f` | a variable: every `$x` in one expression stands for the same name, every `$f` for the same resource |

`model.plan -> ... -> model.plan` is a plan made twice, whatever came between. `tool.$x! -> model -> tool.$x!` is the same tool failing twice in a row. `tool.Edit@$f! -> model -> tool.Read@$f` is a failed edit followed by reading that same file. A variable ranges over the names and resources that occur in the run, so a query with one variable costs one match per value.

## Writing expressions

Parentheses group. A process joins its terms with one operator, so `model -> tool || code` is an error: write `model -> (tool || code)` or `(model -> tool) || code`. Repeats bind to the term before them, and `~` to one step. A signature lists inputs and outputs as `role:medium`, with `[]` for a list, and either side may be empty. Every expression prints back in one canonical form, with the shortest notation that applies.

The [gallery](gallery.md#designs) draws the common agent designs: prompt chains, routing, sectioning, voting, the agent loop, orchestrators, evaluator and optimizer, human in the loop, retrieval and MCP sampling.

## Traces, designs, queries and policies

One syntax does four jobs:

| | Is | Used by |
|---|---|---|
| **trace** | one run: no choice, no pattern, every repeat exact | every view, built from your records by [`trace`](data.md#trace) |
| **design** | every run it allows | `diagram`, `conforms(trace, design)` |
| **query** | a pattern to find inside runs | `highlight`, `find(trace, query)` |
| **policy** | designs and rules a run must keep | `policy`, `check(trace, policy)`, `tracegram check`, `tracegram guard` |

You never write a trace: a view maps your records to one per run. A session of model and tool calls becomes `model -> tool.Read@"app.ts" -> model -> tool.Edit@"app.ts"! -> model`.

`conforms` tests a run against a design. This run follows the agent loop, so the call returns `True`:

```python
tracegram.conforms("model -> tool -> model", "(model -> tool[])* -> model")
```

`find` returns every match of a query, with the positions of its steps. Here one hit, `(model -> tool!){2}`, at steps `0` to `3`:

```python
tracegram.find("model -> tool! -> model -> tool! -> model", "(model -> tool!){2,}")
```

Matching follows three rules:

- A step in a design or query matches any step at least as specific: `tool` matches `tool.search@"q.txt"(q => r)!`, `tool!` matches only failed tools, and `agent{ model }` matches an agent whose body it accepts.
- Parallel branches match in any order: `tool.a || tool.b` accepts `tool.b || tool.a`.
- A query finds the longest match from the left, then continues after it, in every sequence of the run: its top level, each parallel branch and each body.

A step is identified by its position: the order in which the trace prints it, a step before its body. A run's times are listed in the same order.

## Policies

A policy is one or more clauses joined by `&`, and a run keeps it when it keeps every clause:

| Clause | A run keeps it when |
|---|---|
| `D` | it conforms to the design `D` |
| `no P` | the query `P` finds nothing |
| `every p after q` | every step matching `p` has a step matching `q` before it |
| `every p before q` | every step matching `p` has a step matching `q` after it |
| `every p with q` | every step matching `p` has a step matching `q` at the same time |
| `no p after q`, `no p before q`, `no p with q` | no step matching `p` has such a step matching `q` |

```text
every tool.delete after human.approve                  an approval gate
no tool.send after tool.fetch(=> page:untrusted)       nothing goes out once untrusted input came in
no (tool! -> model){3,}                                no three failures in a row
every tool.Edit! before tool.Read                      a failed edit is followed by reading
no tool@$f with tool.Edit@$f                           no file is touched while another step edits it
(model -> tool[])* -> model & no tool.Bash! with tool.Bash
```

A query in `no P` matches consecutive steps of one sequence; a rule relates two steps anywhere in the run, across parallel branches and nested agents. `check` returns each violation with its clause and the positions of its steps:

```python
tracegram.check("tool.delete -> human.approve", "every tool.delete after human.approve")
```

With `partial=True` (`{ partial: true }` in TypeScript) the run may still continue, so `check` reports only what no continuation can repair: a design the run has already left, a `no` clause already broken, an `every … after` without its earlier step. That is what [`tracegram guard`](local.md#guard-a-session) checks before each tool call.

## Meaning

A trace is a partial order of steps: `->` orders, `||` leaves unordered, and a step comes before its body. Two traces are equal when they order the same steps the same way, so `tool.a || tool.b` equals `tool.b || tool.a`, and a design accepts every trace whose order it can produce. Without `||`, a design is a regular expression over steps; with it, its traces are series-parallel. Conformance is decided by matching the trace's structure, never by guessing an interleaving. A rule reads the same order: `after` and `before` follow it, and `with` holds between two steps that neither precedes. Checking a run against a rule takes one pass over its structure.

## Levels

Views compare runs after [abstracting](aggregation.md#abstract) them. `level` sets how much of each step is kept, and `loops` whether a loop keeps how often it ran:

| `level` | Keeps | `model -> tool.read@a(q => r) -> model -> tool.read -> model` |
|---|---|---|
| `full` | everything | `model -> tool.read@a(q => r) -> model -> tool.read -> model` |
| `names` | actors and names | `(model -> tool.read){2} -> model` |
| `actors` | actors | `(model -> tool){2} -> model` |
| `actors`, `loops: "fold"` | the shape of repeats | `(model -> tool)+ -> model` |

With `loops: "fold"`, a run with two rounds and a run with five are one variant, and a loop is marked failed only when every round failed. `abstract(trace, level, loops)` returns the right-hand column, and every run conforms to its own abstraction.

## Limits

Expressions nest at most 64 levels deep, counts are at most 100,000, a trace has at most 100,000 steps and a policy at most 1,000 clauses. Beyond these, `parse` raises `ParseError` and `trace` raises `TraceError`, and readers skip the run.
