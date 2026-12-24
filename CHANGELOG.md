# Changelog

## Unreleased

The first release as agentwatch, a terminal tool with a grammar of agent processes at its core.

- **Live.** `agentwatch` follows the newest Claude Code or Codex session of your folder. Each row is one round of work, with what the agent looked at, changed and ran, what failed and what then worked. Sub-agents branch off, and bars show where the time went.
- **The grammar.** Press `g`, or start with `--grammar`, to read a session as an expression you can search with.
- **All your agents.** `agentwatch agents` shows every session on one screen, with what it does now and what it did for your latest prompt.
- **What to improve.** `agentwatch stats` shows what agents do, what fails, what they recovered from, and advice for each pattern it finds.
- **Search.** `agentwatch find` takes a query, and `--count` ranks what it found. Shell steps carry their command, as in `tool.Bash@"npm test"!`, and `~!` means a step that did not fail.
- **Collisions.** Agents that change one file at the same time are found live, in `stats` and in `check`. `agentwatch guard --install` makes Claude Code ask first.
- **Policies.** `agentwatch check` tests runs against rules, for CI.
- **In Claude Code.** `/agentwatch` shows the live view in a pane beside the chat, and `/agentwatch:analyze` answers questions about your runs.
- **npm and PyPI.** `npx agentwatch` and `uvx agentwatch` run the same program.
