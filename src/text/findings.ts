import type { Clause } from "../grammar/ast";
import { parsePolicy } from "../grammar/parse";
import { printClause } from "../grammar/print";
import { trace } from "../grammar/trace";
import type { TracedRun } from "../standards/runs";
import { bar, moment, plural, short, span, type Line } from "./line";
import { broken, matches, type Pattern } from "./patterns";

export type Corpus = { runs: TracedRun[]; together: TracedRun[] };
type Match = { run: string; at: string; text: string; steps: number[] };
type Broken = Match & { clause: string };
export type Finding = { name: string; advice?: string; matches: Broken[]; scope: string };

const EXAMPLES = 3;
const SHARE = 100;
const EARLIEST = Date.UTC(2000, 0) / 1000;

export const isDated = (seconds: number): boolean => seconds >= EARLIEST;

function located(run: TracedRun, text: string, steps: number[]): Match {
  const at = steps.map((step) => run.time[step]?.[0]).find((start) => start !== undefined);
  return { run: run.id, at: at !== undefined && isDated(at) ? moment(at) : "", text, steps };
}

const inOrder = <M extends Match>(matched: M[]): M[] => matched.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

export const found = (runs: TracedRun[], query: string): Match[] =>
  inOrder(runs.flatMap((run) => matches(trace(run.process), query).map(({ text, steps }) => located(run, text, steps))));

const GROUPS = 20;
const BAR = 16;

function finding(name: string, clauses: Clause[], runs: TracedRun[], isShared: boolean): Finding {
  const matched = runs.flatMap((run) => {
    const process = trace(run.process);
    return clauses.flatMap((clause) => broken(process, clause).map(({ text, steps }) => ({ clause: printClause(clause), ...located(run, text, steps) })));
  });
  const count = countRuns(matched);
  const share = ((SHARE * count) / Math.max(1, runs.length)).toFixed(1);
  const scope = isShared ? plural(count, "time") : `${count.toLocaleString("en-US")} of ${plural(runs.length, "run")} (${share}%)`;
  return { name, matches: inOrder(matched), scope };
}

export const patternsIn = (patterns: Pattern[], { runs, together }: Corpus): Finding[] =>
  patterns.map(({ name, policy, advice, together: isShared }) => ({ ...finding(name, parsePolicy(policy), isShared ? together : runs, isShared), advice }));

export const clausesIn = (policy: string, runs: TracedRun[], isShared = false): Finding[] =>
  parsePolicy(policy).map((clause) => finding(printClause(clause), [clause], runs, isShared));

export const countRuns = (matched: Match[]): number => new Set(matched.map(({ run }) => run)).size;

export function matchLines(matched: Match[]): Line[] {
  const names = matched.map(({ run }) => short(run));
  const width = Math.max(0, ...names.map((name) => name.length));
  return matched.map(({ at, text }, index) => [span(`${names[index].padEnd(width)}  `, "strong"), ...(at ? [span(`${at}  `, "muted")] : []), span(text)]);
}

export function countLines(matched: Match[]): Line[] {
  const counts = new Map<string, number>();
  for (const { text } of matched) counts.set(text, (counts.get(text) ?? 0) + 1);
  const ranked = [...counts].sort(([, a], [, b]) => b - a);
  const more = ranked.length - GROUPS;
  return [
    ...ranked
      .slice(0, GROUPS)
      .map(([text, count]): Line => [
        span(bar(count / ranked[0][1], BAR), "tool"),
        span(count.toLocaleString("en-US").padStart(7)),
        span(`${((SHARE * count) / matched.length).toFixed(1)}%  `.padStart(9), "muted"),
        span(text),
      ]),
    ...(more > 0 ? [[span(`and ${more.toLocaleString("en-US")} more`, "muted")]] : []),
  ];
}

export function findingLines({ name, advice, matches: matched, scope }: Finding): Line[] {
  if (!matched.length) return [[span("✓ ", "good"), span(name, "muted")]];
  const clauses = [...new Set(matched.map(({ clause }) => clause))].filter((clause) => clause !== name);
  const examples = [...new Map(matched.map((match) => [match.run, match])).values()].slice(-EXAMPLES);
  const rest = countRuns(matched) - examples.length;
  return [
    [span("✗ ", "fail"), span(name, "strong"), span(` · ${scope}`, "fail")],
    ...(advice ? [[span(`  ${advice}`)]] : []),
    ...clauses.map((clause): Line => [span(`  ${clause}`, "muted")]),
    ...matchLines(examples).map((line): Line => [span("    "), ...line]),
    ...(rest > 0 ? [[span(`    and ${rest.toLocaleString("en-US")} more`, "muted")]] : []),
  ];
}
