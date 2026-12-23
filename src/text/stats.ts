import { steps, type Step } from "../grammar/ast";
import { label } from "../grammar/print";
import { trace } from "../grammar/trace";
import type { TracedRun } from "../standards/runs";
import { countRuns, findingLines, isDated, patternsIn, type Corpus, type Finding } from "./findings";
import { bar, dayOf, duration, height, padded, plural, span, type Line, type Tone } from "./line";
import { PATTERNS, failures } from "./patterns";

type Activity = { step: string; tone: Tone; count: number; failed: number; recovered: number; seconds: number[] };
type Period = { from: number; to: number; steps: number[]; failed: number[] };
type Summary = { runs: number; period: Period | null; steps: Activity[]; calls: Activity[]; findings: Finding[] };

const DAY = 86_400;
const DAYS = 60;
const [ROWS, WORST] = [12, 8];
const [NAME, BAR, NUMBER] = [30, 16, 11];

const total = (found: Activity[], field: "count" | "failed" | "recovered"): number => found.reduce((sum, each) => sum + each[field], 0);
const share = (part: number, whole: number): string => `${((100 * part) / Math.max(1, whole)).toFixed(1)}%`;
const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const count = (value: number): string => value.toLocaleString("en-US");

export function summarized(corpus: Corpus): Summary {
  const [byStep, byCall] = [new Map<string, Activity>(), new Map<string, Activity>()];
  for (const { process, time } of corpus.runs) {
    const run = trace(process);
    const all = steps(run).map(([step]) => step);
    const outcomes = new Map(failures(run).map(({ step, isRecovered }) => [step, isRecovered]));
    all.forEach((step, position) => {
      for (const [found, resource] of [[byStep, null] as const, [byCall, step.resource] as const]) {
        const each = activity(found, step, resource);
        const interval = time[position];
        each.count += 1;
        each.failed += Number(step.failed);
        each.recovered += Number(outcomes.get(step) ?? false);
        if (interval) each.seconds.push(interval[1] - interval[0]);
      }
    });
  }
  return {
    runs: corpus.runs.length,
    period: periodOf(corpus.runs),
    steps: [...byStep.values()].sort((a, b) => b.count - a.count),
    calls: [...byCall.values()].filter(({ failed }) => failed).sort((a, b) => b.failed - a.failed),
    findings: patternsIn(PATTERNS, corpus).sort((a, b) => countRuns(b.matches) - countRuns(a.matches)),
  };
}

function activity(found: Map<string, Activity>, step: Step, resource: string | null): Activity {
  const name = label({ ...step, resource, sig: null, failed: false });
  const known = found.get(name) ?? { step: name, tone: step.actor, count: 0, failed: 0, recovered: 0, seconds: [] };
  found.set(name, known);
  return known;
}

function periodOf(runs: TracedRun[]): Period | null {
  const timed = runs.flatMap(({ process, time }) =>
    steps(trace(process)).flatMap(([step], position) => {
      const at = time[position]?.[0];
      return at !== undefined && isDated(at) ? [{ at, failed: step.failed }] : [];
    }),
  );
  if (!timed.length) return null;
  const [from, to] = timed.reduce(([first, last], { at }) => [Math.min(first, at), Math.max(last, at)], [Infinity, -Infinity]);
  const cells = Math.min(DAYS, Math.floor(to / DAY) - Math.floor(from / DAY) + 1);
  const [all, failed] = [Array<number>(cells).fill(0), Array<number>(cells).fill(0)];
  for (const step of timed) {
    const cell = Math.min(cells - 1, Math.floor(((step.at - from) / Math.max(1, to - from)) * cells));
    all[cell] += 1;
    failed[cell] += Number(step.failed);
  }
  return { from, to, steps: all, failed };
}

export function stats({ runs, period, steps: found, calls, findings }: Summary): Line[] {
  const [all, failed, recovered] = [total(found, "count"), total(found, "failed"), total(found, "recovered")];
  return [
    [
      span(plural(runs, "run"), "strong"),
      span(` · ${plural(all, "step")}`),
      ...(failed ? [span(" · "), span(`${count(failed)} failed`, "fail"), span(" · "), span(`${count(recovered)} recovered`, "good")] : []),
      span(period ? ` · ${days(period)}` : "", "muted"),
    ],
    ...(period && period.steps.length > 1 ? trend(period) : []),
    ...section("What agents do", activities(found)),
    ...(calls.length ? section("What fails", failing(calls)) : []),
    ...section("What to improve", findings.flatMap(findingLines)),
  ];
}

const section = (title: string, lines: Line[]): Line[] => [[], [span(title, "strong")], [], ...lines];

function days({ from, to }: Period): string {
  return dayOf(from) === dayOf(to) ? dayOf(from) : `${dayOf(from)} to ${dayOf(to)}`;
}

function trend({ steps: all, failed }: Period): Line[] {
  const rates = failed.map((each, cell) => each / Math.max(1, all[cell]));
  const [most, worst] = [Math.max(...all), Math.max(...rates)];
  const cells = (values: number[], highest: number) => values.map((value) => height(value / Math.max(highest, Number.MIN_VALUE))).join("");
  return [
    [],
    [span("steps   ", "muted"), span(cells(all, most), "tool"), span(`  at most ${count(most)}`, "muted")],
    ...(worst ? [[span("failed  ", "muted"), span(cells(rates, worst), "fail"), span(`  at most ${share(worst, 1)}`, "muted")]] : []),
  ];
}

const numbers = (...columns: string[]): string => columns.map((text) => text.padStart(NUMBER)).join("");

function activities(found: Activity[]): Line[] {
  const most = Math.max(1, ...found.map((each) => each.count));
  const rows = found
    .slice(0, ROWS)
    .map(({ step, tone, count: own, failed, seconds }) => [
      span(`${padded(step, NAME)} ${bar(own / most, BAR)}`, tone),
      span(numbers(count(own))),
      span(numbers(failed ? share(failed, own) : ""), "fail"),
      span(numbers(seconds.length ? duration(median(seconds)) : ""), "muted"),
    ]);
  return [[span(`${" ".repeat(NAME + 1 + BAR)}${numbers("steps", "failed", "median")}`, "muted")], ...rows, ...rest(found, ROWS)];
}

function failing(calls: Activity[]): Line[] {
  const most = Math.max(...calls.map(({ failed }) => failed));
  const rows = calls.slice(0, WORST).map(({ step, tone, count: own, failed, recovered }) => {
    const width = Math.max(1, Math.round((BAR * failed) / most));
    const good = Math.round((width * recovered) / failed);
    return [
      span(`${padded(step, NAME)} `, tone),
      span("█".repeat(good), "good"),
      span("░".repeat(width - good), "fail"),
      span(" ".repeat(BAR - width)),
      span(numbers(`${count(failed)}`), "fail"),
      span(numbers(count(recovered)), "good"),
      span(numbers(count(own)), "muted"),
    ];
  });
  return [[span(`${" ".repeat(NAME + 1 + BAR)}${numbers("failed", "recovered", "of")}`, "muted")], ...rows, ...rest(calls, WORST)];
}

const rest = (found: Activity[], shown: number): Line[] => (found.length > shown ? [[span(`and ${count(found.length - shown)} more`, "muted")]] : []);
