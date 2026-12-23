# Usage

agentwatch shows what your agent does while it does it. It reads the sessions that Claude Code and Codex already keep on disk, so there is nothing to set up and nothing is uploaded.

## In your terminal

Run it in a project where you use an agent. It needs Node 20 or later, or Python 3.10 or later, which brings its own Node:

```bash
npx agentwatch
uvx agentwatch
```

To keep the command, run `npm install -g agentwatch` or `uv tool install agentwatch`.

It follows the newest session of the folder, or of the nearest folder above it that has one. Without any, it shows your newest session anywhere. A new session takes over within seconds of its start.

The top line says what the agent is doing, or that it is your turn. Below it is the session as a strip, one cell for each step. A long session puts several steps in one cell and shows the most notable one.

| Cell | Is |
|---|---|
| `┃` | you wrote something |
| `█` | a sub-agent |
| `▅` | a tool |
| `▃` | code of the harness |
| `▁` | the model |
| `✗` | a step that failed |

Under the strip, each line is one turn, with a bar for the time it took. The longest turns fill the bar. Turns that repeat fold into one, as in `(model -> tool.Read){6}`. The lines together are one valid expression in the [grammar](grammar.md), so you can copy a part of a run and search for it. A search marks what it finds in the lines and on the strip.

| Key | Does |
|---|---|
| `↑` `↓` `PgUp` `PgDn` `Home` `End` | scroll; at the end, the view follows the session again |
| `←` `→` | an older or a newer session |
| `/` | search with a query such as `tool! -> model -> tool`, or a policy such as `no tool.Write after tool.WebFetch` |
| `a` | all your agents |
| `?` | what the strip shows, and examples of queries |
| `1` to `9` | show a pattern that was found |
| `n` | the next match |
| `Esc` | clear the search |
| `q` | quit |

`agentwatch live 7f3c2a10` opens one session by the start of its id. `agentwatch live logs/` follows the newest file of any folder of traces, in any [format it reads](data.md), and `--trace` [maps](data.md#your-own-records) other records. When the output is not a terminal, the session is printed once, as in `agentwatch | less`.

## All your agents

`agentwatch agents`, or `a` in the live view, lists the 20 sessions that were active last on your machine, from every project. Each row says what the agent does now, how long it has been quiet, its strip, its steps and its failures. Choose one with `↑` `↓` and open it with `Enter`. Collisions between agents are listed below the rows.

## In Claude Code

```text
/plugin install agentwatch --marketplace sjoerdvink99/agentwatch
```

`/agentwatch` opens the session you are in as a pane beside the chat. It updates while Claude works. `/agentwatch tool!` opens it with a search. The pane has the same patterns and search field as the terminal.

The plugin also has a skill, `/agentwatch:analyze`, with which Claude answers questions about your runs.

On Claude Code before 2.1.275, run `/plugin marketplace add sjoerdvink99/agentwatch`, then `/plugin install agentwatch@agentwatch`.

## When agents collide

Two agents that change one file at the same time overwrite each other's work. It happens between sub-agents, between a session and its background agents, and between two sessions you run in one folder. agentwatch writes agents at work at the same time as one trace, with `||` between them, and keeps the steps on files they share. This example is staged:

![Two agents edit one file at the same time](assets/collision.svg)

On that trace a collision is one rule, `no tool.Edit@$f with tool.Edit@$f`. The live view looks for it while you work, against every other session of the folder active within the hour, and lists it under the trace. Press its number to see the trace above.

An agent knows what was done before it started, and a session also knows what its sub-agent did once that has returned. Everything else counts as at the same time. A session starts anew each time you write to it. Only steps with times are compared.

## Over all your sessions

`stats`, `find` and `check` read the sessions of the current folder, or the files, folders and URLs you name.

```bash
agentwatch stats --since 7d
agentwatch find 'tool.Bash@"npm test"!'
agentwatch find 'tool! -> model -> _' --count
agentwatch find --together 'tool.Edit@$f' ~/.claude/projects
```

`stats` answers three questions:

- **What agents do.** Each kind of step with its count, how often it fails and its median time.
- **What fails.** The files and commands with the most failures. A failure is *recovered* when the same tool later succeeds on the same file or command.
- **What to improve.** The patterns below, with advice and the runs to look at.

`find` searches runs with a [query](grammar.md#patterns) as grep searches text. It prints each match as the expression that was found, oldest first, and exits with 1 when there is none. `--count` ranks what it found with bars.

`--since` takes a span such as `7d` or `12h`, or a date in ISO 8601, read as UTC when it names no zone. `--together` searches the traces of agents at work at the same time. `--json` prints JSON.

The patterns are policies in the grammar, kept in [`grammar/patterns.json`](../grammar/patterns.json):

| Pattern | Policy |
|---|---|
| two agents change one file at once | `no tool.Edit@$f with tool.Edit@$f`, and the same for `tool.Write`, over agents at work at the same time |
| repeats what just failed | `no tool.$x@$f! -> model -> tool.$x@$f!` |
| fails three times in a row | `no (tool! -> model){3,}` |

## A policy for your project

A [policy](grammar.md#policies) says what your sessions should, or should never, do. `agentwatch check` counts the sessions that break each clause, shows where, and exits with 1 when one does. Without `--policy` it checks the patterns above.

```bash
agentwatch check --policy 'every tool.Edit before tool.Bash & no tool.Write after tool.WebFetch'
```

This one asks that something runs after every edit, and that nothing is written once a web page came in.

`--policy` takes the policy or a file that holds it, and `--json` prints every violation. Steps in the JSON are counted in the order of the [trace](grammar.md#traces-designs-queries-and-policies).

## Guard a session

`agentwatch guard` checks each tool call before Claude Code runs it. Turn it on for the folder you are in:

```bash
agentwatch guard --install
```

Claude Code now asks you before an edit to a file that another session or sub-agent is changing. The command adds a hook to `.claude/settings.json` and keeps your other settings. Remove the hook there to turn the guard off.

For rules of your own, add a policy. Running the command again replaces the hook:

```bash
agentwatch guard --install --policy 'no tool.$x! -> model -> tool.$x! -> model -> tool.$x'
```

This asks before a third try of a tool that failed twice in a row. With `--deny` the guard refuses the call instead of asking.

The guard reads the session's transcript, adds the call, and checks the run so far. It asks when this call adds a violation that the session without it does not have. The guard never stops your work because of itself. If the hook's input or the transcript cannot be read, it lets the call through and prints why on standard error.

## What is shown

agentwatch shows the structure of each session: who acted, which tool, which file or command, when, and whether it failed. Of a command it keeps the program and its subcommand, such as `npm test` or `git push`, and never the arguments. It never shows what was said, the prompts, or the contents of files. `--no-resources` also leaves files and commands out of `stats`, `find` and `check`.
