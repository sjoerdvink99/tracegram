import type { Node } from "../grammar/ast";
import { isShell } from "../standards/commands";
import { clipped, span, width, type Line } from "./line";
import { COLUMNS, called, isColumn, work, type Column, type Work } from "./work";

const SEPARATOR = span(", ", "muted");

type Tally = { name: string; kind: Column; steps: number[]; count: number; failed: number; isFixed: boolean; isFile: boolean };

export function names(done: Work[], columns: number, hits: Set<number> = new Set()): Line {
  const isHit = ({ steps }: Tally) => steps.some((step) => hits.has(step));
  const all = tallied(done).sort((a, b) => Number(isHit(b)) - Number(isHit(a)));
  const line: Line = [];
  for (const [index, each] of all.entries()) {
    const left = all.slice(index + 1);
    const signs = signsOf(each);
    const room = columns - width(line) - width(signs) - (left.length ? width(more(left)) : 0);
    const name = { ...span(each.name, each.failed && !each.isFixed ? "fail" : each.kind), steps: each.steps };
    if (index && width([SEPARATOR, name]) > room) return [...line, ...more(all.slice(index))];
    line.push(...(index ? [SEPARATOR, name] : clipped([name], Math.max(1, room))), ...signs);
  }
  return line;
}

export const answered = (done: Work[]): Line =>
  done.some(({ kind }) => kind === "answer") && !done.some(({ kind }) => isColumn(kind)) ? [span("answered", "muted")] : [];

export function latest(run: Node, columns: number): Line {
  const all = work(run);
  const own = all.filter(({ prompt }) => prompt === all[all.length - 1]?.prompt);
  const done = own.filter(({ kind }) => kind === "change" || kind === "run");
  return clipped([...names(done.length ? done : own, columns), ...answered(own)], columns);
}

const more = (left: Tally[]): Line => [{ ...span(`, +${left.length}`, "muted"), steps: left.flatMap(({ steps }) => steps) }];

function tallied(done: Work[]): Tally[] {
  const found = new Map<string, Tally>();
  for (const { step, steps, kind, isFix } of done) {
    if (!isColumn(kind)) continue;
    const key = `${kind} ${step.resource ?? step.name}`;
    const known = found.get(key);
    found.set(key, {
      name: called(step),
      kind,
      steps: [...(known?.steps ?? []), ...steps],
      count: (known?.count ?? 0) + 1,
      failed: (known?.failed ?? 0) + Number(Boolean(step.failed)),
      isFixed: !step.failed && (isFix || Boolean(known?.isFixed)),
      isFile: Boolean(step.resource) && !isShell(step.name),
    });
  }
  return [...found.values()].sort(
    (a, b) =>
      Number(b.failed > 0) - Number(a.failed > 0) ||
      COLUMNS.indexOf(a.kind) - COLUMNS.indexOf(b.kind) ||
      Number(b.isFile) - Number(a.isFile) ||
      b.count - a.count,
  );
}

function signsOf({ count, failed, isFixed }: Tally): Line {
  return [
    ...(count > 1 && !failed ? [span(` ${count}`, "muted")] : []),
    ...(failed ? [span(` ✗${failed > 1 ? failed : ""}`, "fail")] : []),
    ...(isFixed ? [span(" ✓", "good")] : []),
  ];
}
