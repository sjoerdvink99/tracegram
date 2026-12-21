import type { Mapping } from "./channels";
import { mapped } from "./mapping";
import { claudeCode, codex, messages } from "./messages";
import { isObject, list, mapping, objects, records, text, type Record_ } from "./records";
import { expressions, type TracedRun } from "./runs";
import { inspect, langfuse, langsmith, openaiAgents, otel } from "./spans";
import { atif, openhands, sweAgent } from "./trajectories";

const READERS = {
  runs: expressions,
  otel,
  openai_agents: openaiAgents,
  langsmith,
  langfuse,
  inspect,
  messages,
  codex,
  claude_code: claudeCode,
  atif,
  swe_agent: sweAgent,
  openhands,
} satisfies Record<string, (items: unknown[]) => TracedRun[]>;

export type Format = keyof typeof READERS;

const CODEX = new Set(["session_meta", "response_item", "turn_context", "event_msg", "compacted"]);
const SPANS = ["spanId", "span_id", "spanID", "traceId", "trace_id", "attributes"];
const SAMPLE = 64;

export function read(source: unknown, how?: Format | Mapping): TracedRun[] {
  const items = records(source);
  const found = typeof how === "object" ? mapped(items, how) : READERS[how ?? detect(items)](items);
  return found.map((run, index) => (run.id ? run : { ...run, id: String(index) }));
}

const isInspect = (item: Record_) => "epoch" in item && objects(item.events).some((event) => event.event === "model");

function detect(items: unknown[]): Format {
  for (const item of items.filter((each) => typeof each === "string" || isObject(each)).slice(0, SAMPLE)) {
    if (typeof item === "string" || typeof item.process === "string") return "runs";
    const found = shape(item);
    if (found) return found;
  }
  return "messages";
}

function shape(item: Record_): Exclude<Format, "runs"> | null {
  const data = item.data;
  if ("resourceSpans" in item || "batches" in item) return "otel";
  if (item.object === "trace.span" || isObject(item.span_data)) return "openai_agents";
  if ("run_type" in item || "child_runs" in item) return "langsmith";
  if (Array.isArray(item.observations) || "parentObservationId" in item) return "langfuse";
  if (isInspect(item) || objects(item.samples).slice(0, 1).some(isInspect)) return "inspect";
  if (String(item.schema_version ?? "").startsWith("ATIF") || ("steps" in item && "agent" in item)) return "atif";
  if (CODEX.has(text(item.type) ?? "") && isObject(item.payload)) return "codex";
  if ((item.type === "user" || item.type === "assistant") && "sessionId" in item && isObject(item.message)) return "claude_code";
  if (Array.isArray(item.trajectory) || String(item.trajectory_format ?? "").startsWith("mini-swe-agent")) return "swe_agent";
  if (("action" in item || "observation" in item) && "source" in item) return "openhands";
  if (objects(list(item.history).slice(0, 1)).some((event) => shape(event) === "openhands")) return "openhands";
  const nested = objects(list(item.spans).slice(0, 1)).map(shape)[0];
  if (nested) return nested;
  const spans = isObject(data) && "spans" in data;
  const jaeger = ("traceID" in item && "spans" in item) || objects(data).some((each) => "spans" in each);
  if (spans || jaeger || SPANS.some((key) => key in item) || "span_id" in mapping(item.context)) return "otel";
  return null;
}
