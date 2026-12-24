#!/usr/bin/env node
import { version } from "../../package.json";
import { parsed, type Options } from "./options";

const USAGE = `agentwatch: see what your agents do, live

  agentwatch                        follow the newest Claude Code or Codex session of this folder
  agentwatch live <session>         open one session, or a file or folder of traces
  agentwatch agents                 every agent on this machine, on one screen
  agentwatch stats [<records>]      what agents do, what fails and what to improve
  agentwatch find <query> [<records>]
                                    every place where a pattern occurs
  agentwatch check [<records>]      runs that break a policy; exits with 1 when one does
  agentwatch guard                  check a tool call from a Claude Code PreToolUse hook

<records> is one or more files, folders or URLs. Without it, the sessions of this folder.

  --policy <policy>   a policy, or a file that holds one; check and guard have built-in patterns
  --since <when>      keep runs since a date such as 2026-12-01, or a span such as 7d or 12h
  --grammar           write a session as an expression instead of drawing it
  --count             have find rank what it found
  --together          search what agents did to the same files at the same time
  --json              print stats, find or check as JSON
  --trace <mapping>   map the fields of your records, as JSON or a JSON file
  --no-resources      leave out files and commands
  --install           turn guard on for Claude Code in this folder
  --deny              have guard refuse a call instead of asking

  agentwatch stats --since 7d
  agentwatch find 'tool.Bash@"npm test"!'
  agentwatch find 'tool! -> model -> _' --count
  agentwatch check --policy "no tool.Write after tool.WebFetch"`;

const SEARCHES = ["find", "check"];

type Command = (options: Options) => Promise<number>;

const COMMANDS = new Map<string, () => Promise<Command>>([
  ["live", async () => (await import("./live")).live],
  ["agents", async () => (await import("./live")).agents],
  ["stats", async () => (await import("./stats")).stats],
  ["find", async () => (await import("./find")).find],
  ["check", async () => (await import("./check")).check],
  ["guard", async () => (await import("./guard")).guard],
]);

async function run(args: string[]): Promise<number> {
  const { positionals, ...flags } = parsed(args);
  if (flags.version || flags.help) {
    console.log(flags.version ? version : USAGE);
    return 0;
  }
  const [first = "live"] = positionals;
  const command = COMMANDS.get(first);
  if (!command) throw new Error(`unknown command ${JSON.stringify(first)}, expected one of ${[...COMMANDS.keys()].join(", ")}`);
  return (await command())({ ...flags, sources: positionals.slice(1) });
}

const args = process.argv.slice(2);

try {
  process.exitCode = await run(args);
} catch (error) {
  console.error(`agentwatch: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = SEARCHES.some((each) => args.includes(each)) ? 2 : 1;
}
