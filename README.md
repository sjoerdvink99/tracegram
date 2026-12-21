<p align="center"><img src="docs/assets/logo.svg" width="96" alt=""></p>

<h1 align="center">tracegram</h1>

<p align="center">See what your agent does, live in your terminal, written in a small formal grammar.</p>

<p align="center"><a href="https://github.com/sjoerdvink99/tracegram/actions/workflows/ci.yml"><img src="https://github.com/sjoerdvink99/tracegram/actions/workflows/ci.yml/badge.svg" alt="CI"></a> <a href="https://www.npmjs.com/package/tracegram"><img src="https://img.shields.io/npm/v/tracegram" alt="npm"></a> <a href="https://pypi.org/project/tracegram/"><img src="https://img.shields.io/pypi/v/tracegram" alt="PyPI"></a> <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License"></a></p>

Run this in a project where you use Claude Code or Codex:

```bash
npx tracegram
```

With Python, run `uvx tracegram`. It follows your newest session and writes it down as it happens. There is nothing to set up, and nothing leaves your machine. This is a real [public session](docs/assets/NOTICE.txt):

```text
50 steps · 6 failed · 7m · Bash 5 · Read 4 · PowerShell 4 · Write 4

human
-> model -> tool.Read! -> tool.Bash!                        5.3s
-> (model -> tool.PowerShell!){4}                            35s
-> model -> tool.Bash                                       2.5s
-> model -> tool.ToolSearch                                 2.9s
-> model -> tool.WebFetch                                    21s
-> (model -> tool.Write){2}                                   4m
-> model -> tool.Bash                                       3.5s
-> model -> tool.Grep                                       4.0s
-> model -> tool.Bash -> tool.Write                          13s
-> model -> tool.Write                                      5.1s
-> model                                                    9.7s
-> human
-> (model -> tool.Read){3}                                   11s
-> (model -> tool.Edit){4}                                   27s
-> model -> tool.Bash                                       2.7s
-> model                                                    4.1s

1 retries a tool that just failed ×2
2 fails three times in a row ×1
```

Every line is one turn. The model called PowerShell and failed (`!`) four times in a row, then recovered. What you see is an expression in the grammar, and you search it with one. Press `/` and type `tool! -> model -> tool`.

## When agents collide

Two sessions, or two sub-agents, that change one file at the same time overwrite each other. tracegram sees it while it happens and shows both sides as one expression. This example is staged:

```text
agent."7f3c2a10"{
  tool.Edit@"src/cart.ts"                    20:47
  -> tool.Edit@"src/cart.ts"!                20:50
  -> tool.Edit@"src/cart.ts"                 20:51
} || agent.b81d44ce{
  tool.Read@"src/cart.ts"                    20:46
  -> tool.Edit@"src/cart.ts"                 20:49
}
```

The rule behind it is `no tool.Edit@$f with tool.Edit@$f`. As a [hook](docs/usage.md#guard-a-session), `tracegram guard` asks you before the second agent writes.

## In Claude Code

```text
/plugin install tracegram --marketplace sjoerdvink99/tracegram
```

`/tracegram` shows the session you are in, live, in a pane beside the chat. `/tracegram:analyze` lets Claude answer questions about your runs.

## Commands

| | |
|---|---|
| `tracegram` | follow this folder's newest session, live |
| `tracegram live 7f3c2a10` | open one session, or a file or folder of traces |
| `tracegram stats` | count steps, failures and patterns over all sessions |
| `tracegram find 'tool.$x! -> model -> tool.$x!'` | find every place where a pattern occurs |
| `tracegram check --policy "no tool.Write after tool.WebFetch"` | list the runs that break a policy, for CI |
| `tracegram guard` | check each Claude Code tool call before it runs |

It also reads OpenTelemetry, LangSmith, Langfuse, Inspect AI and [other traces](docs/data.md).

## The grammar

One syntax writes four things. A **trace** is what one run did, a **design** every run a system allows, a **query** a pattern to find, and a **policy** what every run must keep.

```text
trace    human -> model -> tool.Read@"app.ts" -> model -> tool.Edit@"app.ts"! -> model
design   (model -> tool[])* -> model
query    tool.$x! -> model -> tool.$x!
policy   every tool.delete after human.approve & no tool.Edit@$f with tool.Edit@$f
```

`->` is then, `||` at the same time, `|` a choice, `{ … }` a context of its own, `@` a file and `!` a failure. See [Grammar](docs/grammar.md).

## Documentation

- [Usage](docs/usage.md): keys, commands, policies and the guard
- [Grammar](docs/grammar.md): the full language and what it means
- [Data](docs/data.md): the traces it reads, and how to map your own

[Contributions](CONTRIBUTING.md) are welcome. To cite tracegram, use [CITATION.cff](CITATION.cff). Released under the [MIT License](LICENSE).
