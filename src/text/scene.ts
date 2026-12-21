import { remember } from "../collections";
import { children, steps, type Node } from "../grammar/ast";
import { label } from "../grammar/print";
import { trace } from "../grammar/trace";
import type { Interval, TracedRun } from "../standards/runs";
import { timedSequence } from "../standards/timed";
import { layout } from "./layout";
import { clipped, duration, plural, span, timeOf, width, type Line, type Span } from "./line";
import { PATTERNS, matches, type Pattern } from "./patterns";
import { together } from "./together";

export type Subject = { run: TracedRun; others: TracedRun[] };
type Found = Pattern & { count: number };
export type Search = { text: string; count: number; error: string | null };
export type Scene = { summary: Line; doing: string | null; trace: Line[]; patterns: Found[]; search: Search | null; marked: number[] };

const CLOCK = 7;
const TOP = 4;

const SCENES = new WeakMap<Subject, Map<string, Scene>>();

export const scene = (subject: Subject, columns: number, query: string | null): Scene =>
  remember(
    remember(SCENES, subject, () => new Map()),
    `${columns} ${query ?? ""}`,
    () => composed(subject, columns, query),
  );

export const NEARBY = 3_600_000;

export const subjectOf = (earlier: Subject | null, run: TracedRun, others: TracedRun[]): Subject =>
  earlier?.run === run && earlier.others.length === others.length && others.every((each, index) => each === earlier.others[index]) ? earlier : { run, others };

type Drawn = { process: Node; time: Interval[] };

function composed({ run, others }: Subject, columns: number, query: string | null): Scene {
  const process = trace(run.process);
  const meetings = together([run, ...others])
    .filter(({ runs }) => runs.includes(run.id))
    .map(({ trace: met }) => ({ process: trace(met.process), time: met.time }));
  const meetingsOf = ({ policy }: Pattern) => meetings.filter((meeting) => matches(meeting.process, policy).length);
  const shared = PATTERNS.find((pattern) => pattern.together && pattern.policy === query);
  const { process: drawn, time } = shared ? inTurn(meetingsOf(shared)) : { process, time: run.time };
  const search = query ? searched(drawn, query) : null;
  const hits = new Set(search?.steps);
  const timed = time.some(Boolean);
  const room = Math.max(1, timed ? columns - CLOCK : columns);
  const lines = layout(drawn, room, !shared).map((line) => clipped(line, room).map((each) => marked(each, hits)));
  return {
    summary: summary(process, run.time),
    doing: doing(process),
    trace: timed ? lines.map((line) => [...line, ...(shared ? started : clock)(line, time, columns)]) : lines,
    patterns: PATTERNS.flatMap((pattern) => {
      const count = pattern.together ? meetingsOf(pattern).length : matches(process, pattern.policy, { partial: true }).length;
      return count ? [{ ...pattern, count }] : [];
    }),
    search: search && { text: search.text, count: search.count, error: search.error },
    marked: lines.flatMap((line, index) => (line.some((each) => each.marked) ? [index] : [])),
  };
}

function inTurn(meetings: Drawn[]): Drawn {
  const { node, time } = timedSequence(meetings.map(({ process, time: own }) => ({ node: process, time: own, branches: [] })));
  return { process: node, time };
}

function doing(process: Node): string | null {
  const last = process.t === "seq" ? process.items[process.items.length - 1] : process;
  if (last?.t !== "step") return children(process).length ? "working" : null;
  if (last.actor === "model") return null;
  return last.actor === "human" ? "thinking" : label({ ...last, resource: null, sig: null });
}

function searched(process: Node, text: string): Search & { steps: number[] } {
  try {
    const found = matches(process, text, { partial: true });
    return { text, count: found.length, error: null, steps: found.flatMap((hit) => hit.steps) };
  } catch (error) {
    return { text, count: 0, error: (error instanceof Error ? error.message : String(error)).split("\n")[0], steps: [] };
  }
}

const marked = (each: Span, hits: Set<number>): Span => (each.steps?.some((step) => hits.has(step)) ? { ...each, marked: true } : each);

function elapsed(intervals: Interval[]): number | null {
  let [start, end] = [Infinity, -Infinity];
  for (const interval of intervals) {
    if (!interval) continue;
    start = Math.min(start, interval[0]);
    end = Math.max(end, interval[1]);
  }
  return end >= start ? end - start : null;
}

function clock(line: Line, time: Interval[], columns: number): Line {
  const taken = elapsed(line.flatMap((each) => (each.steps ?? []).map((step) => time[step])));
  return taken ? [span(duration(taken).padStart(columns - width(line)), "muted")] : [];
}

function started(line: Line, time: Interval[], columns: number): Line {
  const own = line.filter(({ text, steps: at }) => at && !text.endsWith("{")).flatMap(({ steps: at = [] }) => at);
  const start = own.length ? time[own[0]]?.[0] : undefined;
  return start === undefined ? [] : [span(timeOf(start).padStart(columns - width(line)), "muted")];
}

function summary(process: Node, time: Interval[]): Line {
  const all = steps(process).map(([step]) => step);
  const failed = all.filter((step) => step.failed).length;
  const taken = elapsed(time);
  const names = new Map<string, number>();
  for (const { actor, name } of all) if (actor === "tool" && name) names.set(name, (names.get(name) ?? 0) + 1);
  const top = [...names].sort(([, a], [, b]) => b - a).slice(0, TOP);
  return [
    span(plural(all.length, "step")),
    ...(failed ? [span(" · ", "muted"), span(`${failed} failed`, "fail")] : []),
    ...(taken === null ? [] : [span(` · ${duration(taken)}`, "muted")]),
    ...top.map(([name, count]) => span(` · ${name} ${count}`, "muted")),
  ];
}
