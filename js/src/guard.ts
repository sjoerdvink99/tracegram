import { existsSync } from "node:fs";
import { check } from "./grammar/check";
import { parsePolicy } from "./grammar/parse";
import { key, printClause } from "./grammar/print";
import { trace } from "./grammar/trace";
import { records } from "./files";
import { MESSAGES } from "./standards/conventions";
import { resourceOf } from "./standards/messages";
import { read } from "./standards/read";
import { identifier, isObject, mapping, objects, text, type Record_ } from "./standards/records";
import type { TracedRun } from "./standards/runs";

type Found = { run: string; clause: string; steps: number[] };

const SUBAGENTS = new Set(MESSAGES.subagents);

const located = (positions: number[]) => {
  if (!positions.length) return "ends before the design does";
  const shown = positions.length > 6 ? [...positions.slice(0, 3), "…", positions[positions.length - 1]] : positions;
  return `[${shown.join(", ")}]`;
};

export function checked(found: TracedRun[], policy: string): { violations: Found[]; summary: string } {
  const parsed = parsePolicy(policy);
  const violations = found.flatMap((run) => check(trace(run.process), parsed).map((each) => ({ run: run.id, ...each })));
  const lines = parsed.map(printClause).flatMap((clause) => {
    const own = violations.filter((each) => each.clause === clause);
    const broken = [...new Set(own.map((each) => each.run))];
    const share = found.length ? ((100 * broken.length) / found.length).toFixed(1) : "0.0";
    const where = (run: string) =>
      own
        .filter((each) => each.run === run)
        .map((each) => located(each.steps))
        .join(", ");
    return [
      `${broken.length ? "✗" : "✓"} ${clause}`,
      `  ${broken.length} of ${found.length} runs break it (${share}%)`,
      ...broken.slice(0, 3).map((run) => `  ${run}: ${where(run)}`),
    ];
  });
  return { violations, summary: lines.join("\n") };
}

function candidate(event: Record_): string {
  const name = text(event.tool_name) ?? "";
  const input = mapping(event.tool_input);
  if (SUBAGENTS.has(name)) return `agent${suffix(identifier(input.subagent_type))}`;
  const resource = resourceOf(input, text(event.cwd));
  return `tool${suffix(identifier(name))}${resource ? `@${key(resource)}` : ""}`;
}

const suffix = (name: string | null) => (name ? `.${name}` : "");

function finished(lines: unknown[]): unknown[] {
  const returned = new Set(
    lines.flatMap((line) =>
      objects(mapping(mapping(line).message).content).flatMap((block) => (block.type === "tool_result" ? [text(block.tool_use_id)] : [])),
    ),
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

function counts(process: string | null, policy: string): Map<string, number> {
  const found = new Map<string, number>();
  if (process === null) return found;
  for (const { clause } of check(trace(process), policy, { partial: true })) found.set(clause, (found.get(clause) ?? 0) + 1);
  return found;
}

export async function guard(input: string, policy: string, decision: "ask" | "deny"): Promise<string | null> {
  try {
    parsePolicy(policy);
    const event = mapping(JSON.parse(input));
    const transcript = text(event.transcript_path) ?? "";
    if (!existsSync(transcript)) throw new Error(`cannot read the transcript ${JSON.stringify(transcript)}`);
    const lines = await records(transcript);
    const id = text(event.session_id);
    const recorded = lines
      .filter((line) => mapping(line).isSidechain !== true)
      .some((line) => objects(mapping(mapping(line).message).content).some((block) => block.type === "tool_use" && text(block.id) === text(event.tool_use_id)));
    const now = session(lines, id)?.process ?? null;
    const step = candidate(event);
    const current = now === null ? step : recorded ? now : `(${now}) -> ${step}`;
    const before = counts(session(finished(lines), id)?.process ?? null, policy);
    const broken = [...counts(current, policy)].filter(([clause, count]) => count > (before.get(clause) ?? 0)).map(([clause]) => clause);
    if (!broken.length) return null;
    const reason = `tracegram: this call breaks ${broken.join(" & ")}`;
    return JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: decision, permissionDecisionReason: reason } });
  } catch (error) {
    console.error(`tracegram guard: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}
