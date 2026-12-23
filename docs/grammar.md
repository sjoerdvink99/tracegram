# Grammar

An expression describes an agent process: what happened in one run, or what may happen in any run. Steps compose in sequence, in parallel or as a choice, repeat, and nest a process inside a step. A policy joins expressions and rules into what every run must keep.

```text
process  ::= term -> term -> …                                       sequence
           | term || term || …                                       parallel
           | term | term | …                                         choice
term     ::= step | (process) | ... | term repeat
step     ::= ~ actor .key @key (sig) {process} outcome               all but actor optional
outcome  ::= ! | ~!                                                  failed, did not fail
actor    ::= model | tool | agent | human | code | _
key      ::= name | string | $name
sig      ::= reps => reps                                            either side may be empty
reps     ::= rep, rep, …
rep      ::= role:medium[]                                           :medium and [] optional
repeat   ::= * | + | ? | {n} | {n,} | {n,m} | [] | [n] | [n,] | [n,m]
policy   ::= clause & clause & …
clause   ::= process | no process | every step order step | no step order step
order    ::= after | before | with
```

The words on either side of `::=` stand for a part, `…` continues the pattern, and the rest is written as shown. A *name*, *role* or *medium* is an identifier (letters, digits and `_`, not starting with a digit); a *string* is double-quoted as in JSON and writes any other key, such as `tool."web-search"` or `@"src/app.ts"`; *n* ≤ *m* are counts. A `{` followed by a count is a repeat, otherwise a body.

## Steps

A step is one thing an agent did. Its actor says what kind of thing:

| Actor | Is | Example |
|---|---|---|
| `model` | one inference | `model.plan` |
| `tool` | an action the model chose | `tool.search` |
| `agent` | a delegated process with its own context | `agent.worker{ model -> tool }` |
| `human` | input, approval or feedback | `human.approve` |
| `code` | deterministic harness logic | `code.check` |

Only the actor is required. `.` names the step, `@` the file it touched or the command it ran, a signature what went in and came out, a body `{ … }` the process that ran in its own context, and `!` that it failed:

```text
tool.Edit@"src/app.ts"!
tool.Bash@"npm test"
tool.search(query:text => hit:doc[])
```

A signature lists representations as `role:medium`, with `[]` for a list. Either side of `=>` may be empty.

## Composition

| | Written | Means |
|---|---|---|
| sequence | `model -> tool` | one after the other |
| parallel | `tool.read || tool.grep` | at the same time |
| choice | `agent.billing | agent.tech` | one of them |

A process joins its terms with one operator, so there is no precedence to learn: `model -> tool || code` is an error, and `model -> (tool || code)` says what it means. A router picks one specialist, and sections run in parallel until code merges them:

```text
model.route -> (agent.billing | agent.tech | model.answer)
(model.intro || model.method || model.results) -> code.merge
```

## Repetition

A term repeats in sequence with `{n,m}` or as parallel copies with `[n,m]`; leave out `m` for no limit. Repeats bind to the term before them and stack, so `tool[2]{3}` is three rounds of two parallel calls.

| Written | Means |
|---|---|
| `(model -> tool){2,5}` | two to five times, one after the other |
| `model.answer[5]` | five copies at the same time |
| `a*`, `a+`, `a?` | `a{0,}`, `a{1,}`, `a{0,1}` |
| `a{n}`, `a[n]` | exactly `n` times, exactly `n` copies |
| `a[]` | `a[0,]`: one copy per item, as `hit:doc[]` is one representation per item |

The agent loop calls tools, any number in parallel, until the model answers. Voting asks the same question five times at once:

```text
(model -> tool[])* -> model
model.answer[5] -> code.vote
```

## Nesting

A body runs a whole process inside one step. Fan-out and nesting together give the orchestrator: one worker per task, each with its own tool loop.

```text
model.plan(=> task:text[]) -> agent.worker{ (model -> tool[])* -> model }[] -> model.synthesize
```

## Patterns

Designs and queries may leave things open:

| Written | Matches |
|---|---|
| `_` | any one step, with its body |
| `...` | any process, also none: steps, parallel blocks, nested agents |
| `~tool.delete` | any one step that `tool.delete` does not match |
| `tool~!` | a tool that did not fail; `tool` alone matches both |
| `tool.$x`, `tool@$f` | a variable: every `$x` in one expression stands for the same key |

`model.plan -> ... -> model.plan` is a plan made twice. `tool.$x@$f! -> ... -> tool.$x@$f~!` is a failure the agent recovered from. `tool.Edit@$f! -> model -> tool.Read@$f` is a failed edit followed by reading that file. A variable ranges over the keys that occur in the run.

## Traces, designs, queries and policies

One syntax does four jobs:

| | Is | Used by |
|---|---|---|
| **trace** | one run: no choice, no pattern, every repeat exact | the live view |
| **design** | every run it allows | `check`, `guard` |
| **query** | a pattern to find inside runs | `/`, `find` |
| **policy** | designs and rules every run must keep | `/`, `check`, `guard` |

You never write a trace. agentwatch [reads](data.md) your records into one per run, such as `model -> tool.Read@"app.ts" -> model -> tool.Edit@"app.ts"! -> model`. Every expression prints back in one canonical form.

Matching follows four rules:

- A step matches any step at least as specific: `tool` matches `tool.search@"q.txt"(q => r)!`, `tool!` only failed tools, and `agent{ model }` an agent whose body it accepts.
- Parallel branches match in any order: `tool.a || tool.b` accepts `tool.b || tool.a`.
- In a query with `->`, a step also matches a parallel block that holds such a step. `tool.Edit@$f -> ... -> tool.Edit@$f` finds two edits of a file, also when the agent made other calls at the same time.
- A query finds the longest match from the left, then continues after it, in every sequence of the run: its top level, each parallel branch and each body.

A step is its position in the order the trace prints it, a step before its body. A run's times are listed in the same order.

## Policies

A policy is one or more clauses joined by `&`; a run keeps it when it keeps every clause:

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
every tool.$x@$f! before tool.$x@$f~!                  every failure is recovered from
no tool@$f with tool.Edit@$f                           no file is touched while another step edits it
(model -> tool[])* -> model & no tool.Bash! with tool.Bash
```

`no P` matches consecutive steps of one sequence; a rule relates two steps anywhere in the run, across parallel branches and nested agents. `agentwatch check` prints each violation with its clause and its steps.

[`agentwatch guard`](usage.md#guard-a-session) checks a session that is still running, so it reports only what no continuation can repair: a design the run has already left, a `no` clause already broken, or an `every … after` without its earlier step.

## Meaning

A trace is a partial order of steps: `->` orders, `||` leaves unordered, and a step comes before its body. Two traces are equal when they order the same steps the same way, so `tool.a || tool.b` equals `tool.b || tool.a`. Without `||`, a design is a regular expression over steps; with it, its traces are series-parallel. Conformance is decided on the trace's structure, never by guessing an interleaving. A rule reads the same order: `after` and `before` follow it, and `with` holds between two steps that neither precedes. Checking a rule takes one pass over the trace.

## Limits

Expressions nest at most 64 levels deep, counts are at most 100,000, a trace has at most 100,000 steps and a policy at most 1,000 clauses. Beyond these, an expression is an error and a run is skipped.
