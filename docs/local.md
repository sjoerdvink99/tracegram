# Your own runs

tracegram reads the sessions your agents already leave on disk. Claude Code keeps them in `~/.claude/projects/`, one folder per project and one `.jsonl` per session, with each sub-agent beside it. Nothing is uploaded: every command below runs on your machine.

## Look at your sessions

```bash
pip install "tracegram[save]"          # or: npm install -g tracegram
tracegram report ~/.claude/projects/-Users-me-code-my-app --open
```

The folder name is the project's path with every character that is not a letter or digit replaced by `-`. `--open` writes the page to a temporary file and opens it. `--since 7d` keeps the sessions of the last week, `--since 2026-12-01` those since a date or time in ISO 8601, read as UTC when it names no zone. `~/.claude/projects` on its own reads every project as one corpus, and two folders are compared:

```bash
tracegram report ~/.claude/projects --since 30d --open
tracegram report ~/.claude/projects/<project-a> ~/.claude/projects/<project-b> --open
```

Codex keeps its sessions in `~/.codex/sessions/`, Inspect AI its logs in `logs/*.eval`; both read the same way.

## Ask Claude Code

The tracegram plugin adds two skills to Claude Code. `/tracegram:sessions` reports on the sessions of the project you are in, opens the page and lists what is worth a look; `/tracegram:sessions all` does so for every project, and `/tracegram:sessions compare <a> <b>` for two. `/tracegram:tracegram` analyses and draws any runs.

```text
/plugin install tracegram --marketplace sjoerdvink99/tracegram
```

From a checkout of this repository, `make local` installs the working copy as the `tracegram` command, and these two lines in Claude Code install its plugin:

```text
/plugin marketplace add /path/to/tracegram
/plugin install tracegram@tracegram
```

## A policy for your project

A [policy](grammar.md#policies) says what your sessions should, or should never, do. `tracegram check` counts the sessions that break each clause, with the steps where they do, and exits with 1 when one does:

```bash
tracegram check ~/.claude/projects/<project> --policy 'no tool.$x! -> model -> tool.$x! & no tool@$f with tool.Edit@$f'
```

```text
✗ no tool.$x! -> model -> tool.$x!
  9 of 43 runs break it (20.9%)
  <session>: [213, 214, 215]
✓ no tool@$f with tool.Edit@$f
  0 of 43 runs break it (0.0%)
```

`--policy` takes the policy or a file that holds it, and `--json` prints every violation. Steps are counted in the order of the [trace](grammar.md#traces-designs-queries-and-policies); `tracegram report <folder> --policy <policy>` puts a view of the breaking runs on top of the page, with their steps marked.

## Guard a session

`tracegram guard` checks each tool call before Claude Code runs it. When the call would break the policy, Claude Code asks you first; with `--deny` it refuses the call. Put the policy in `.claude/policy.tg` and the hook in `.claude/settings.json`:

```json
{ "hooks": { "PreToolUse": [ { "matcher": "*", "hooks": [ { "type": "command", "command": "tracegram guard --policy .claude/policy.tg" } ] } ] } }
```

```text
no tool.$x! -> model -> tool.$x! -> model -> tool.$x & no tool.Write after tool.WebFetch
```

The first clause asks before a third try of a tool that failed twice in a row; the second before writing a file once the session has fetched a web page.

The guard reads the session's transcript, adds the call, and checks the run so far with [`partial`](grammar.md#policies): it asks when this call adds a violation that the session without it does not have. A call made inside a sub-agent is checked too, but the transcript links a sub-agent's own steps to the session only once the sub-agent has finished, so the guard does not see the earlier steps of a sub-agent that is still running, nor two sub-agents that edit one file at the same moment; `tracegram check` finds those afterwards. The guard never stops your work because of itself: if the hook's input or the transcript cannot be read, it lets the call through and prints why on standard error.

## What the page holds

A report holds the structure of each session: who acted, which tool, which file, when, and whether it failed. It never holds what was said, the prompts, or the contents of files. `--no-resources` also drops the files.
