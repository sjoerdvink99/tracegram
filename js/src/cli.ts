#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { checked, guard } from "./guard";
import { isFolder, isUrl, label, runs, since, unique } from "./files";
import { compile, load, render, report, validate, version } from "./index";
import type { Mapping, Spec, VConcatSpec } from "./spec";
import type { TracedRun } from "./standards/runs";
import { unplaced } from "./standards/timed";

const USAGE = `usage: tracegram <spec.json | expression | -> [-o out] [--vega]
       tracegram report <records> [<records>] [--trace mapping] [--policy policy] [--since when] [--no-resources] [-o report.html] [--open]
       tracegram check <records> [<records>] --policy policy [--trace mapping] [--since when] [--json]
       tracegram guard --policy policy [--deny]

  tracegram view.json -o figure.svg
  tracegram view.json --vega -o figure.vg.json
  tracegram "(model -> tool[])* -> model" > loop.svg
  tracegram report logs/                          a folder is one corpus
  tracegram report before.jsonl after.jsonl       two sources are compared
  tracegram report https://example.org/runs.jsonl a URL is read like a file
  tracegram report events.jsonl --trace '{"run": "session", "actor": "type"}'
  tracegram report ~/.claude/projects/my-project --since 7d --open
  tracegram check runs.jsonl --policy "every tool.delete after human.approve"
  cat view.json | tracegram -`;

const HOME = "https://sjoerdvink99.github.io/tracegram/";

const VALUED = ["-o", "--trace", "--policy", "--since"];

const PAGE = (title: string, library: string, spec: string, shown: string) => `<!doctype html>
<html>
<head><meta charset="utf-8"><title>${title}</title></head>
<body style="margin:24px;font-family:ui-monospace,monospace;color:#1c2027">
<div id="view"></div>
<details><summary>Spec</summary><pre>${shown}</pre></details>
<footer style="margin-top:16px;font-size:11px;color:#6a7280">Made with <a href="${HOME}">tracegram</a> ${version} · <a href="${HOME}#cite">cite</a></footer>
<script>${library}</script>
<script>tracegram.embed(document.getElementById("view"), ${spec});</script>
</body>
</html>
`;

const escaped = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const args = process.argv
  .slice(2)
  .flatMap((arg) => (arg.startsWith("--") && arg.includes("=") ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)] : [arg]));
const option = (flag: string) => (args.includes(flag) ? (args[args.indexOf(flag) + 1] ?? null) : null);
const flag = (name: string) => args.includes(name);
const positional = args.filter((arg, index) => !arg.startsWith("--") && arg !== "-o" && !VALUED.includes(args[index - 1]));
const [command] = positional;
const sources = ["report", "check", "guard"].includes(command) ? positional.slice(1) : positional.slice(0, 1);

function read(source: string): Spec {
  if (source === "-") return JSON.parse(readFileSync(0, "utf8"));
  if (source.endsWith(".json")) return JSON.parse(readFileSync(source, "utf8"));
  return { mark: "diagram", process: source };
}

const textOf = (value: string): string => (existsSync(value) ? readFileSync(value, "utf8") : value);

const mapped = (mapping: string | null): Mapping | undefined => (mapping === null ? undefined : JSON.parse(textOf(mapping)));

async function loaded(trace: Mapping | undefined): Promise<TracedRun[]> {
  if (!sources.length) throw new Error(`${command} needs a file, a folder or a URL of records`);
  if (sources.length > 2) throw new Error(`${command} compares two sources; put more in one folder to read them as one corpus`);
  const labels = sources.map(label);
  const named = labels[0] === labels[1] ? sources : labels;
  const found: TracedRun[] = [];
  for (const [index, source] of sources.entries()) {
    const labelled = (await runs(source, trace)).map((run) => (sources.length === 2 ? { ...run, group: named[index] } : run));
    found.push(...unique(found, labelled, named[index]));
  }
  const when = option("--since");
  const kept = when === null ? found : since(found, when, Date.now() / 1000, (untimed) => console.error(`tracegram: ${untimed} runs have no times; kept`));
  return flag("--no-resources") ? kept.map(unplaced) : kept;
}

function grouping(trace: Mapping | undefined, found: TracedRun[]): Mapping | undefined {
  if (!found.some((run) => run.group)) return undefined;
  return typeof trace?.group === "object" ? { group: { field: "group", order: trace.group.order } } : { group: "group" };
}

async function page(): Promise<string> {
  const trace = mapped(option("--trace"));
  const policy = option("--policy");
  const found = await loaded(trace);
  const spec: VConcatSpec = report({ values: found, format: "runs" }, grouping(trace, found), policy === null ? undefined : textOf(policy).trim());
  const single = sources.length === 1 && !isFolder(sources[0]);
  const source = isUrl(sources[0]) ? sources[0] : basename(sources[0]);
  const shown = single ? { data: { url: source }, ...(trace ? { trace } : {}), vconcat: spec.vconcat } : { trace: spec.trace, vconcat: spec.vconcat };
  const library = readFileSync(new URL("./tracegram.min.js", import.meta.url), "utf8");
  const title = escaped(sources.map((each) => basename(each)).join(" · "));
  return PAGE(title, library, JSON.stringify(validate(spec)).replace(/</g, "\\u003c"), escaped(JSON.stringify(shown, null, 2)));
}

function opened(target: string): void {
  const [program, ...rest] = process.platform === "darwin" ? ["open"] : process.platform === "win32" ? ["cmd", "/c", "start", ""] : ["xdg-open"];
  spawn(program, [...rest, target], { detached: true, stdio: "ignore" }).unref();
}

async function reporting(): Promise<number> {
  const target = option("-o") ?? (flag("--open") ? join(tmpdir(), `tracegram-${Date.now()}.html`) : "report.html");
  writeFileSync(target, await page());
  console.error(`tracegram: wrote ${target}`);
  if (flag("--open")) opened(target);
  return 0;
}

async function checking(): Promise<number> {
  const policy = option("--policy");
  if (policy === null) throw new Error("check needs --policy, a policy or a file that holds one");
  const result = checked(await loaded(mapped(option("--trace"))), textOf(policy).trim());
  console.log(flag("--json") ? JSON.stringify(result.violations, null, 2) : result.summary);
  return result.violations.length ? 1 : 0;
}

async function guarding(): Promise<number> {
  const policy = option("--policy");
  if (policy === null) throw new Error("guard needs --policy, a policy or a file that holds one");
  const decision = await guard(readFileSync(0, "utf8"), textOf(policy).trim(), flag("--deny") ? "deny" : "ask");
  if (decision) console.log(decision);
  return 0;
}

async function drawing(): Promise<number> {
  const [source] = sources;
  const spec = read(source);
  const base = source.endsWith(".json") ? `${dirname(source)}/` : "";
  const text = flag("--vega") ? JSON.stringify(compile(await load(spec, base)), null, 2) : await render(spec, base);
  const output = option("-o");
  if (output) writeFileSync(output, text);
  else process.stdout.write(text + "\n");
  return 0;
}

const COMMANDS: Record<string, () => Promise<number>> = { report: reporting, check: checking, guard: guarding };

if (flag("-v") || flag("--version")) {
  console.log(version);
  process.exit(0);
}

if ((sources.length === 0 && command !== "guard" && !COMMANDS[command]) || flag("-h") || flag("--help")) {
  console.error(USAGE);
  process.exit(flag("-h") || flag("--help") ? 0 : 1);
}

try {
  process.exitCode = await (COMMANDS[command] ?? drawing)();
} catch (error) {
  console.error(`tracegram: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = command === "check" ? 2 : 1;
}
