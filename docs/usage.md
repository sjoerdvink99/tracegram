# Usage

tracegram shows what your agent does while it does it. It reads the sessions that Claude Code and Codex already keep on disk, so there is nothing to set up and nothing is uploaded.

## In your terminal

Run it in a project where you use an agent. It needs Node 20 or later, or Python 3.10 or later, which brings its own Node:

```bash
npx tracegram
uvx tracegram
```

To keep the command, run `npm install -g tracegram` or `uv tool install tracegram`.

It follows the newest session of the folder, or of the nearest folder above it that has one. Without any, it shows your newest session anywhere. A new session takes over within seconds of its start.

Each line is one turn, with how long it took. The top line says what the agent is doing, or that it is your turn. Turns that repeat fold into one, as in `(model -> tool.Bash){6}`, and a failed step ends in `!`. The lines together are one valid expression in the [grammar](grammar.md), so you can copy a part of a run and search for it.

| Key | Does |
|---|---|
| `↑` `↓` `PgUp` `PgDn` `Home` `End` | scroll; at the end, the view follows the session again |
| `←` `→` | an older or a newer session |
| `/` | search with a query such as `tool! -> model -> tool`, or a policy such as `no tool.Write after tool.WebFetch` |
| `?` | examples of queries |
| `1` to `9` | show a pattern that was found |
| `n` | the next match |
| `Esc` | clear the search |
| `q` | quit |

`tracegram live 7f3c2a10` opens one session by the start of its id. `tracegram live logs/` follows the newest file of any folder of traces, in any [format it reads](data.md), and `--trace` [maps](data.md#your-own-records) other records. When the output is not a terminal, the session is printed once, as in `tracegram | less`.

## In Claude Code

```text
/plugin install tracegram --marketplace sjoerdvink99/tracegram
```

`/tracegram` opens the session you are in as a pane beside the chat. It updates while Claude works. `/tracegram tool!` opens it with a search. The pane has the same patterns and search field as the terminal.

The plugin also has a skill, `/tracegram:analyze`, with which Claude answers questions about your runs.

On Claude Code before 2.1.275, run `/plugin marketplace add sjoerdvink99/tracegram`, then `/plugin install tracegram@tracegram`.

## When agents collide

Two agents that change one file at the same time overwrite each other's work. It happens between sub-agents, between a session and its background agents, and between two sessions you run in one folder. tracegram writes agents at work at the same time as one trace, with `||` between them, and keeps the steps on files they share. This example is staged:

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

On that trace a collision is one rule, `no tool.Edit@$f with tool.Edit@$f`. The live view looks for it while you work, against every other session of the folder active within the hour, and lists it under the trace. Press its number to see the trace above.

An agent knows what was done before it started, and a session also knows what its sub-agent did once that has returned. Everything else counts as at the same time. A session starts anew each time you write to it. Only steps with times are compared.

## Over all your sessions

`stats`, `find` and `check` read the sessions of the current folder, or the files, folders and URLs you name.

```bash
tracegram stats --since 7d
tracegram find 'tool.$x! -> model -> tool.$x!'
tracegram find --together 'tool.Edit@$f' ~/.claude/projects
```

`stats` counts the steps, failures and median times over every session of the folder, and the runs with a pattern worth a look. `find` searches runs with a [query](grammar.md#patterns) as grep searches text. It prints each match as the expression that was found, oldest first, and exits with 1 when there is none. `--together` searches the traces of agents at work at the same time. `--since` takes a span such as `7d` or `12h`, or a date in ISO 8601, read as UTC when it names no zone.

The patterns are policies in the grammar, kept in [`grammar/patterns.json`](../grammar/patterns.json):

| Pattern | Policy |
|---|---|
| two agents change one file at once | `no tool.Edit@$f with tool.Edit@$f`, and the same for `tool.Write`, over agents at work at the same time |
| retries a tool that just failed | `no tool.$x! -> model -> tool.$x!` |
| fails three times in a row | `no (tool! -> model){3,}` |

## A policy for your project

A [policy](grammar.md#policies) says what your sessions should, or should never, do. `tracegram check` counts the sessions that break each clause, shows where, and exits with 1 when one does. Without `--policy` it checks the patterns above.

```bash
tracegram check --policy 'no tool.$x! -> model -> tool.$x! & no tool.Write after tool.WebFetch'
```

```text
✗ no tool.$x! -> model -> tool.$x! · 9 of 43 runs (20.9%)
    <session>  <date>  tool.Bash! -> model -> tool.Bash!
✓ no tool.Write after tool.WebFetch
```

`--policy` takes the policy or a file that holds it, and `--json` prints every violation. Steps in the JSON are counted in the order of the [trace](grammar.md#traces-designs-queries-and-policies).

## Guard a session

`tracegram guard` checks each tool call before Claude Code runs it. When the call would break a rule, Claude Code asks you first; with `--deny` it refuses the call. Without `--policy` it looks for the patterns above, so it asks before an edit to a file that another session or sub-agent is changing. Install the command with `npm install -g tracegram`, and put the hook in `.claude/settings.json`:

```json
{ "hooks": { "PreToolUse": [ { "matcher": "*", "hooks": [ { "type": "command", "command": "tracegram guard" } ] } ] } }
```

For rules of your own, write them in a file such as `.claude/policy.tg` and add `--policy .claude/policy.tg`:

```text
no tool.$x! -> model -> tool.$x! -> model -> tool.$x & no tool.Write after tool.WebFetch
```

The first clause asks before a third try of a tool that failed twice in a row; the second before writing a file once the session has fetched a web page.

The guard reads the session's transcript, adds the call, and checks the run so far. It asks when this call adds a violation that the session without it does not have. The guard never stops your work because of itself. If the hook's input or the transcript cannot be read, it lets the call through and prints why on standard error.

## What is shown

tracegram shows the structure of each session: who acted, which tool, which file, when, and whether it failed. It never shows what was said, the prompts, or the contents of files. `--no-resources` also leaves the files out of `stats`, `find` and `check`.
