---
name: analyze
description: Analyze and debug runs of LLM agents with tracegram, a grammar of agent processes. Use when asked to look at, summarize, debug or check agent traces, trajectories, sessions or eval logs, such as Claude Code or Codex sessions, OpenTelemetry or OpenInference spans, LangSmith or Langfuse exports, Inspect AI .eval logs, SWE-agent or OpenHands trajectories, or any JSONL of agent steps.
---

# tracegram

tracegram writes every run of an agent as an expression in a small grammar, such as `human -> model -> tool.search! -> model`, and searches and checks many runs at once.

## 1. Get the facts

Without a source, each command reads the Claude Code and Codex sessions of the current folder. A source is a file, a folder or a URL, and the format is detected.

```bash
npx -y tracegram@latest stats --since 7d
npx -y tracegram@latest find 'tool.$x! -> model -> tool.$x!' logs/
npx -y tracegram@latest check logs/ --policy 'no tool.Write after tool.WebFetch'
npx -y tracegram@latest live 7f3c2a10
```

- `stats` counts steps, failures and median times, and lists the runs with a pattern worth a look.
- `find` prints every match of a query with its run and time. It exits with 1 when there is none.
- `check` prints each clause of a policy with the runs that break it. It exits with 1 when a run breaks one, which is a finding and not an error.
- `live` prints one session, by the start of its id, as one expression with times.
- `--together` makes `find` and `check` search agents that worked on the same files at the same time, written `agent.a{ … } || agent.b{ … }`.
- `--json` makes `find` and `check` print JSON.

Records in no known format need a mapping of their fields. Actors are `model`, `tool`, `agent`, `human` and `code`:

```bash
npx -y tracegram@latest stats events.jsonl --trace '{"run": "session", "actor": {"field": "type", "map": {"llm": "model"}}, "name": "tool", "failed": "error"}'
```

## 2. Write the pattern

| Written | Means |
|---|---|
| `tool.Edit@"src/app.ts"!` | an actor, its name, the file it touched, and that it failed |
| `->` `\|\|` `\|` | then, at the same time, or. One operator per process, so write `model -> (tool.a \|\| tool.b)` |
| `{2,5}` `*` `+` `?` `[]` | repeats in sequence, and `[]` parallel copies |
| `agent.worker{ model -> tool }` | a sub-agent with its own steps |
| `_` `...` `~tool.Bash` | any one step, any process, any step but that one |
| `tool.$x` `tool@$f` | a variable: the same name or file throughout |
| `no P` | a policy: the pattern never occurs |
| `every tool.delete after human.approve` | a policy with `after`, `before` or `with` between two steps |

Names and files that are not identifiers are quoted, as in `tool."web-search"`. Join the clauses of a policy with `&`.

## 3. Report back

Answer the question first. Give the numbers you read and what they count, quote the expressions you found with their run, and include the command so the user can run it again. The user sees their own session live with `/tracegram`, or with `npx tracegram` in a terminal.
