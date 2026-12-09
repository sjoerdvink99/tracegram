---
name: sessions
description: Report on the user's own Claude Code sessions with tracegram, for this project, all projects, or one named project; open an interactive page and state the facts that matter, such as retry loops, repairs and collisions between sub-agents. Use when the user asks what their Claude Code sessions do, to look at their agent traces, or for a demo of tracegram on local data.
argument-hint: "[all | <project name> | compare <a> <b>] [--since 7d]"
---

# Your Claude Code sessions

Claude Code keeps one `.jsonl` per session in `~/.claude/projects/<folder>/`, with sub-agents beside it. tracegram reads them as they are. Nothing leaves the machine, and the page holds the structure of each session (who acted, which tool, which file, when, whether it failed), never its text.

## 1. The command

Use `tracegram` when it is on the PATH: `make local` in a tracegram checkout puts the working copy there. Otherwise use `uvx --from "tracegram[save]" tracegram`. Call it `TG` below.

## 2. The sessions

The folder of the current project is the working directory with every character that is not a letter or digit replaced by `-`:

```bash
echo "$HOME/.claude/projects/$(pwd | sed 's/[^A-Za-z0-9]/-/g')"
```

From the arguments, `$ARGUMENTS`:

- none: that folder. If it does not exist, say so and list the five most recent folders.
- `all`: `~/.claude/projects`.
- a name: the folders under `~/.claude/projects` whose name contains it, case ignored. If there are several, list them with their number of sessions and ask which.
- `compare <a> <b>`: two folders, found as above; the page compares them.
- `--since <span>`: pass it on, for example `--since 7d` or `--since 2026-12-01`.

## 3. The page

```bash
TG report <folder> [<folder>] [--since <span>] --open
```

It opens in the browser: the variants, which step follows which, the steps that fail, and one run of the selection. Click a variant to filter every view.

## 4. The facts

Each fact is a clause of one policy, so one command counts them all. `check` exits with 1 when a run breaks a clause, which is expected here:

```bash
TG check <folder> [--since <span>] --policy 'no tool.$x! -> model -> tool.$x! & no (tool! -> model){3,} & every tool.Edit! before tool.Read & no tool@$f with tool.Edit@$f & no tool@$f with tool.Write@$f & no agent with agent'
```

| Clause | Reads as |
|---|---|
| `no tool.$x! -> model -> tool.$x!` | the same tool fails, and is called again at once and fails again |
| `no (tool! -> model){3,}` | three failures in a row |
| `every tool.Edit! before tool.Read` | a failed edit is followed by reading |
| `no tool@$f with tool.Edit@$f`, `… tool.Write@$f` | a file is touched while another step writes it, at the same time |
| `no agent with agent` | sub-agents run at the same time |

## 5. The answer

At most twelve lines: how many sessions and from when, then one line per clause with its count and share, then the two or three findings worth a look, each with the session and steps that `check` printed. Name the page that was opened. Offer to write a policy for the project, such as `no tool.Edit@$f with tool.Edit@$f`, and to guard it with `tracegram guard`, described at https://sjoerdvink99.github.io/tracegram/local/.
