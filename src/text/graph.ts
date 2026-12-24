import type { Node } from "../grammar/ast";
import { clipped, span, width, type Line } from "./line";
import { answered, names } from "./names";
import { COLUMNS, isColumn, work, type Column, type Work } from "./work";

type Unit = { each: Work; body: Work[]; isBranch: boolean };
type Row = { head: Line; done: Work[] };
export type Graph = { heading: Line; rows: Line[] };

const TITLES: Record<Column, string> = { look: "looked at", change: "changed", run: "ran" };
const HEAD = { least: 6, most: 20, share: 1 / 3 };
const GAP = 2;
const RAIL = "│ ";

export function graph(run: Node, columns: number, hits?: Set<number>): Graph {
  const all = work(run);
  const rows = lane(all, "");
  const longest = Math.max(HEAD.least, ...rows.map(({ head }) => width(head) + GAP));
  const wide = Math.min(longest, HEAD.most, Math.floor(columns * HEAD.share));
  const each = Math.floor((columns - wide) / COLUMNS.length);
  const table = (head: Line, cells: Line[]): Line => [...cell(head, wide), ...cells.flatMap((line) => cell(line, each))];
  const count = (column: Column) => all.filter(({ kind }) => kind === column).length.toLocaleString("en-US");
  return {
    heading: table(
      [],
      COLUMNS.map((column) => [span(TITLES[column], column), span(` ${count(column)}`, "muted")]),
    ),
    rows: rows.map(({ head, done }) => {
      const cells = COLUMNS.map((column) =>
        names(
          done.filter(({ kind }) => kind === column),
          each - GAP,
          hits,
        ),
      );
      const asides = done.filter(({ kind }) => !isColumn(kind)).flatMap(({ steps }) => steps);
      const own = head.map((part, index) => (index === head.length - 1 ? { ...part, steps: [...(part.steps ?? []), ...asides] } : part));
      return table(own, [[...cells[0], ...answered(done)], ...cells.slice(1)]);
    }),
  };
}

function cell(line: Line, columns: number): Line {
  const own = clipped(line, columns - 1);
  return [...own, span(" ".repeat(columns - width(own)))];
}

function lane(all: Work[], indent: string, head?: Line): Row[] {
  const rows: Row[] = head ? [{ head, done: [] }] : [];
  let isOpen = rows.length > 0;
  units(all).forEach((unit, index, found) => {
    const { each, isBranch } = unit;
    if (isBranch) rows.push(...branch(unit, indent, isTogether(found[index - 1], unit), isTogether(unit, found[index + 1])));
    else if (each.kind === "human") rows.push({ head: prompted(each, indent), done: [] });
    else {
      if (!isOpen || startsRound(each, rows[rows.length - 1])) rows.push({ head: [span(indent + RAIL, "muted")], done: [] });
      rows[rows.length - 1].done.push(each);
    }
    isOpen = !isBranch;
  });
  return rows;
}

const prompted = ({ prompt, depth, steps }: Work, indent: string): Line => [span(indent, "muted"), { ...span(depth ? "❯" : `❯ ${prompt}`, "human"), steps }];

const startsRound = ({ kind }: Work, { done }: Row): boolean => kind === "change" && done.some((earlier) => earlier.kind === "run");

function units(all: Work[]): Unit[] {
  const found: Unit[] = [];
  for (const each of all) {
    const last = found.at(-1);
    if (last && each.depth > last.each.depth) {
      last.body.push(each);
      last.isBranch = true;
    } else found.push({ each, body: [], isBranch: each.kind === "agent" });
  }
  return found;
}

const isTogether = (one?: Unit, other?: Unit): boolean => Boolean(one?.isBranch && other?.isBranch && one.each.group && one.each.group === other.each.group);

function branch({ each, body }: Unit, indent: string, isJoined: boolean, isFollowed: boolean): Row[] {
  const fork = isJoined ? (isFollowed ? "│├ " : "│╰ ") : isFollowed ? "├┬ " : "├─ ";
  const { name, actor, failed } = each.step;
  const head: Line = [span(indent + fork, "muted"), { ...span(`${failed ? "✗ " : ""}${name ?? actor}`, failed ? "fail" : "agent"), steps: each.steps }];
  return lane(body, indent + (isFollowed ? "││ " : "│  "), head);
}
