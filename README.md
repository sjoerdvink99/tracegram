<p align="center"><img src="docs/assets/logo.svg" width="96" alt=""></p>

<h1 align="center">agentwatch</h1>

<p align="center">See what your agents do, live in your terminal. Find what fails, what repeats and where they collide.</p>

<p align="center"><a href="https://github.com/sjoerdvink99/agentwatch/actions/workflows/ci.yml"><img src="https://github.com/sjoerdvink99/agentwatch/actions/workflows/ci.yml/badge.svg" alt="CI"></a> <a href="https://www.npmjs.com/package/agentwatch"><img src="https://img.shields.io/npm/v/agentwatch" alt="npm"></a> <a href="https://pypi.org/project/agentwatch/"><img src="https://img.shields.io/pypi/v/agentwatch" alt="PyPI"></a> <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License"></a></p>

Run this in a project where you use Claude Code or Codex:

```bash
npx agentwatch
```

With Python, run `uvx agentwatch`. There is nothing to set up, and your sessions stay on your machine. This is a real [public session](docs/assets/NOTICE.txt):

<p align="center"><img src="docs/assets/live.svg" width="760" alt="A session in agentwatch. A strip shows every step, and below it each turn is a line such as model -> tool.PowerShell@dir! with a bar for how long it took."></p>

The strip is the whole session, one cell for each step. Below it, every line is one turn, with a bar for the time it took. `@` names the file or command, and `!` means it failed. Here the agent tried five ways to list a folder before one worked.

What you see is an expression in a small grammar, and you search with the same grammar. Press `/` and type `tool! -> model -> tool`.

## What you can do

| You want to | Run |
|---|---|
| follow the session in this folder | `agentwatch` |
| see all your agents on one screen | `agentwatch agents` |
| learn what fails and what to improve | `agentwatch stats` |
| find a pattern in every session | `agentwatch find 'tool.Bash@"npm test"!'` |
| rank what happens most | `agentwatch find 'tool! -> model -> _' --count` |
| test runs against rules in CI | `agentwatch check --policy "no tool.Write after tool.WebFetch"` |
| be asked before two agents edit one file | `agentwatch guard --install` |

It also reads OpenTelemetry, LangSmith, Langfuse, Inspect AI and [other traces](docs/data.md).

## What fails, and what recovers

`agentwatch stats` reads all sessions of a folder. Green is a failure the agent recovered from, and red is one it left behind. These are 28 real sessions:

<p align="center"><img src="docs/assets/stats.svg" width="760" alt="Statistics of 28 sessions with the most used tools, the commands that fail most and how often the agent recovered, and three patterns with advice."></p>

## When agents collide

Two agents that change one file at the same time overwrite each other. agentwatch sees it while it happens, between sub-agents and between sessions. This example is staged:

<p align="center"><img src="docs/assets/collision.svg" width="760" alt="Two agents side by side in one expression, each with an edit of src/cart.ts, marked as a collision."></p>

The rule behind it is `no tool.Edit@$f with tool.Edit@$f`. With `agentwatch guard --install`, Claude Code asks you before the second agent writes.

## In Claude Code

```text
/plugin install agentwatch --marketplace sjoerdvink99/agentwatch
```

`/agentwatch` shows your session in a pane beside the chat. `/agentwatch:analyze` lets Claude answer questions about your runs.

## The grammar

One syntax writes four things:

```text
trace    human -> model -> tool.Read@"app.ts" -> model -> tool.Edit@"app.ts"!      what one run did
design   (model -> tool[])* -> model                                               every run a system allows
query    tool.$x@$f! -> ... -> tool.$x@$f~!                                        a pattern to find
policy   every tool.delete after human.approve                                     what every run must keep
```

`->` is then, `||` at the same time, `|` a choice and `{ … }` a context of its own. `!` failed, `~!` did not fail, and `$x` is the same name throughout.

## Documentation

- [Usage](docs/usage.md): keys, commands, policies and the guard
- [Grammar](docs/grammar.md): the full language and what it means
- [Data](docs/data.md): the traces it reads, and how to map your own

[Contributions](CONTRIBUTING.md) are welcome. To cite agentwatch, use [CITATION.cff](CITATION.cff). Released under the [MIT License](LICENSE).
