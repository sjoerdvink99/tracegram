#!/usr/bin/env node
import { version } from "../../package.json";
import { parsed, type Options } from "./options";

const USAGE = `tracegram: see what your agent does, live, in a grammar

  tracegram                         follow this folder's newest Claude Code or Codex session
  tracegram live <session | records>   open one session, a file, or the newest file of a folder
  tracegram stats [<records>]       steps, failures and patterns over all runs
  tracegram find <query> [<records>]   every place where a pattern occurs
  tracegram check [<records>]       runs that break a policy; exits with 1 when one does
  tracegram guard                   check a tool call from a Claude Code PreToolUse hook

<records> is one or more files, folders or URLs. Without it, the sessions of this folder.

  --policy <policy>   a policy, or a file that holds one; check and guard have built-in patterns
  --since <when>      keep runs since a date such as 2026-12-01, or a span such as 7d or 12h
  --trace <mapping>   map the fields of your records, as JSON or a JSON file
  --no-resources      leave out file names
  --json              print what find or check found as JSON
  --together          search what agents did to the same files at the same time
  --deny              have guard refuse a call instead of asking

  tracegram stats --since 7d
  tracegram find 'tool.$x! -> model -> tool.$x!'
  tracegram check --policy "no tool.Write after tool.WebFetch"`;

const SEARCHES = ["find", "check"];

type Command = (options: Options) => Promise<number>;

const COMMANDS = new Map<string, () => Promise<Command>>([
  ["live", async () => (await import("./live")).live],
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
  console.error(`tracegram: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = SEARCHES.some((each) => args.includes(each)) ? 2 : 1;
}
