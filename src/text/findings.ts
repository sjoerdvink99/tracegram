import type { Clause } from "../grammar/ast";
import { parsePolicy } from "../grammar/parse";
import { printClause } from "../grammar/print";
import { trace } from "../grammar/trace";
import type { TracedRun } from "../standards/runs";
import { moment, plural, short, span, type Line } from "./line";
import { broken, matches, type Pattern } from "./patterns";

export type Corpus = { runs: TracedRun[]; together: TracedRun[] };
type Match = { run: string; at: string; text: string; steps: number[] };
type Broken = Match & { clause: string };
type Finding = { name: string; matches: Broken[]; scope: string };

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
  patterns.map(({ name, policy, together: isShared }) => finding(name, parsePolicy(policy), isShared ? together : runs, isShared));

export const clausesIn = (policy: string, runs: TracedRun[], isShared = false): Finding[] =>
  parsePolicy(policy).map((clause) => finding(printClause(clause), [clause], runs, isShared));

export const countRuns = (matched: Match[]): number => new Set(matched.map(({ run }) => run)).size;

export function matchLines(matched: Match[]): Line[] {
  const names = matched.map(({ run }) => short(run));
  const width = Math.max(0, ...names.map((name) => name.length));
  return matched.map(({ at, text }, index) => [span(`${names[index].padEnd(width)}  `, "strong"), ...(at ? [span(`${at}  `, "muted")] : []), span(text)]);
}

export function findingLines({ name, matches: matched, scope }: Finding): Line[] {
  if (!matched.length) return [[span("✓ ", "good"), span(name, "muted")]];
  const clauses = [...new Set(matched.map(({ clause }) => clause))].filter((clause) => clause !== name);
  const examples = [...new Map(matched.map((match) => [match.run, match])).values()].slice(-EXAMPLES);
  const rest = countRuns(matched) - examples.length;
  return [
    [span("✗ ", "fail"), span(name, "strong"), span(` · ${scope}`, "fail")],
    ...clauses.map((clause): Line => [span(`  ${clause}`, "muted")]),
    ...matchLines(examples).map((line): Line => [span("    "), ...line]),
    ...(rest > 0 ? [[span(`    and ${rest.toLocaleString("en-US")} more`, "muted")]] : []),
  ];
}
