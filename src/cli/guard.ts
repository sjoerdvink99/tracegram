import { existsSync, readFileSync } from "node:fs";
import { parsePolicy } from "../grammar/parse";
import { key, printClause } from "../grammar/print";
import { trace } from "../grammar/trace";
import { install } from "./install";
import { policyOf, type Options } from "./options";
import { neighbors } from "./sessions";
import { records, runs } from "./sources";
import { MESSAGES } from "../standards/conventions";
import { directory, resourceOf } from "../standards/messages";
import { read } from "../standards/read";
import { literal, isObject, mapping, objects, text, type Record_ } from "../standards/records";
import type { TracedRun } from "../standards/runs";
import { PATTERNS, matches, type Pattern } from "../text/patterns";
import { together } from "../text/together";

const SHARED = PATTERNS.filter(({ together: isShared }) => isShared);
const SUBAGENTS = new Set(MESSAGES.subagents);

function candidate(event: Record_, base: string | null): string {
  const name = text(event.tool_name) ?? "";
  const input = mapping(event.tool_input);
  if (SUBAGENTS.has(name)) return `agent${suffix(literal(input.subagent_type))}`;
  const resource = resourceOf(name, input, base);
  return `tool${suffix(literal(name))}${resource ? `@${key(resource)}` : ""}`;
}

const suffix = (name: string | null) => (name ? `.${key(name)}` : "");

const blocksOf = (line: unknown): Record_[] => objects(mapping(mapping(line).message).content);

function finished(lines: unknown[]): unknown[] {
  const returned = new Set(
    lines.flatMap((line) => [text(mapping(line).toolUseId), ...blocksOf(line).map((block) => (block.type === "tool_result" ? text(block.tool_use_id) : null))]),
  );
  return lines.map((line) => {
    const message = mapping(mapping(line).message);
    if (!isObject(line) || !Array.isArray(message.content)) return line;
    const content = objects(message.content).filter((block) => block.type !== "tool_use" || returned.has(text(block.id)));
    return { ...line, message: { ...message, content } };
  });
}

function session(lines: unknown[], id: string | null): TracedRun | undefined {
  const found = read(lines, "claude_code");
  return found.find((run) => run.id === id) ?? found[0];
}

function called(run: TracedRun | undefined, step: string, now: number): TracedRun {
  return { id: run?.id ?? "", process: run ? `(${run.process}) -> ${step}` : step, time: [...(run?.time ?? []), [now, now]] };
}

function counts(run: TracedRun | undefined, others: TracedRun[], patterns: Pattern[]): Map<string, number> {
  if (!run) return new Map();
  const met = together([run, ...others]).filter((meeting) => meeting.runs.includes(run.id));
  const count = (process: string, policy: string) => matches(trace(process), policy, { partial: true }).length;
  return new Map(
    patterns.map((pattern) => {
      const processes = pattern.together ? met.map((meeting) => meeting.trace.process) : [run.process];
      return [pattern.name, processes.reduce((total, process) => total + count(process, pattern.policy), 0)];
    }),
  );
}

async function active(transcript: string): Promise<TracedRun[]> {
  const found: TracedRun[] = [];
  for (const path of neighbors(transcript, Date.now())) found.push(...(await runs(path, "claude_code")));
  return found;
}

const clausesOf = (policy: string): Pattern[] =>
  parsePolicy(policy)
    .map(printClause)
    .map((clause) => ({ name: `this call breaks ${clause}`, policy: clause, together: false }));

export async function decide(input: string, policy: string | undefined, decision: "ask" | "deny"): Promise<string | null> {
  try {
    const event = mapping(JSON.parse(input));
    const transcript = text(event.transcript_path) ?? "";
    if (!existsSync(transcript)) throw new Error(`cannot read the transcript ${JSON.stringify(transcript)}`);
    const lines = await records(transcript);
    const id = text(event.session_id);
    const linked = new Set(objects(lines).map((line) => (line.toolUseId ? text(line.agentId) : null)));
    const isRecorded = objects(lines)
      .filter((line) => line.isSidechain !== true || linked.has(text(line.agentId)))
      .some((line) => blocksOf(line).some((block) => block.type === "tool_use" && text(block.id) === text(event.tool_use_id)));
    const now = session(lines, id);
    const step = candidate(event, directory(objects(lines)) ?? text(event.cwd));
    const current = isRecorded ? now : called(now, step, Date.now() / 1000);
    const isOwn = isRecorded || text(event.agent_id) === null;
    const patterns = policy === undefined ? (isOwn ? SHARED : []) : clausesOf(policy);
    const others = policy === undefined ? await active(transcript) : [];
    const before = counts(session(finished(lines), id), others, patterns);
    const broken = [...counts(current, others, patterns)].filter(([name, count]) => count > (before.get(name) ?? 0)).map(([name]) => name);
    if (!broken.length) return null;
    const reason = `agentwatch: ${broken.join(", ")}`;
    return JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: decision, permissionDecisionReason: reason } });
  } catch (error) {
    console.error(`agentwatch guard: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

export async function guard(options: Options): Promise<number> {
  const policy = policyOf(options);
  if (policy !== undefined) parsePolicy(policy);
  if (options.install) {
    console.log(`agentwatch: guard is on in ${install(options, process.cwd())}`);
    return 0;
  }
  const decision = await decide(readFileSync(0, "utf8"), policy, options.deny ? "deny" : "ask");
  if (decision) console.log(decision);
  return 0;
}
