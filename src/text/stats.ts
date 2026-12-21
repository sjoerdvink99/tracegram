import { steps } from "../grammar/ast";
import { label } from "../grammar/print";
import { trace } from "../grammar/trace";
import type { TracedRun } from "../standards/runs";
import { countRuns, findingLines, isDated, patternsIn, type Corpus } from "./findings";
import { dayOf, duration, padded, plural, span, type Line, type Tone } from "./line";
import { PATTERNS } from "./patterns";

type Activity = { name: string; tone: Tone; count: number; failed: number; seconds: number[] };

const ROWS = 15;
const BAR = 16;
const NAME = 28;

export function stats(corpus: Corpus): Line[] {
  const { runs } = corpus;
  const findings = patternsIn(PATTERNS, corpus).sort((a, b) => countRuns(b.matches) - countRuns(a.matches));
  const found = activities(runs);
  const total = found.reduce((sum, { count }) => sum + count, 0);
  const failed = found.reduce((sum, each) => sum + each.failed, 0);
  return [
    [
      span(plural(runs.length, "run"), "strong"),
      span(` · ${plural(total, "step")} · `),
      span(`${share(failed, total)} failed`, failed ? "fail" : "muted"),
      span(period(runs), "muted"),
    ],
    [],
    ...table(found),
    [],
    ...findings.flatMap(findingLines),
  ];
}

function activities(runs: TracedRun[]): Activity[] {
  const found = new Map<string, Activity>();
  for (const { process, time } of runs) {
    steps(trace(process)).forEach(([step], index) => {
      const name = label({ ...step, resource: null, sig: null, failed: false });
      const activity = found.get(name) ?? { name, tone: step.actor, count: 0, failed: 0, seconds: [] };
      const interval = time[index];
      activity.count += 1;
      activity.failed += Number(step.failed);
      if (interval) activity.seconds.push(interval[1] - interval[0]);
      found.set(name, activity);
    });
  }
  return [...found.values()].sort((a, b) => b.count - a.count);
}

function table(found: Activity[]): Line[] {
  const most = Math.max(1, ...found.map(({ count }) => count));
  const rows = found
    .slice(0, ROWS)
    .map(({ name, tone, count, failed, seconds }) => [
      span(padded(name, NAME), tone),
      span(` ${"█".repeat(Math.ceil((BAR * count) / most)).padEnd(BAR)}`, tone),
      span(count.toLocaleString("en-US").padStart(8)),
      span((failed ? share(failed, count) : "").padStart(9), "fail"),
      span((seconds.length ? duration(median(seconds)) : "").padStart(9), "muted"),
    ]);
  const more = found.length - rows.length;
  return [
    [span(`${"step".padEnd(NAME + BAR + 1)}${"count".padStart(8)}${"failed".padStart(9)}${"median".padStart(9)}`, "muted")],
    ...rows,
    ...(more > 0 ? [[span(`and ${more} more`, "muted")]] : []),
  ];
}

const share = (part: number, whole: number): string => `${whole ? ((100 * part) / whole).toFixed(1) : "0.0"}%`;

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

function period(runs: TracedRun[]): string {
  let [first, last] = [Infinity, -Infinity];
  for (const { time } of runs) {
    for (const interval of time) {
      if (!interval) continue;
      first = Math.min(first, interval[0]);
      last = Math.max(last, interval[1]);
    }
  }
  if (last < first || !isDated(first)) return "";
  return dayOf(first) === dayOf(last) ? ` · ${dayOf(first)}` : ` · ${dayOf(first)} to ${dayOf(last)}`;
}
