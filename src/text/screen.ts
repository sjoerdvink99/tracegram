import { duration, short, span, type Line, type Span } from "./line";
import { scene, type Form, type Scene, type Subject } from "./scene";

export type Shown = { project: string; name: string; modified: number; position: number; total: number };
type Top = number | "tail" | "match";
export type View = { shown: Shown | null; subject: Subject | null; query: string | null; form: Form; top: Top };
export type Size = { columns: number; rows: number };
export type Drawn = { above: Line[]; body: Line[]; patterns: Line[]; search: Line[]; scene: Scene | null; top: number; room: number; end: number };

export const START: View = { shown: null, subject: null, query: null, form: "graph", top: "tail" };

const LIVE = 5_000;
const AWAY = 600_000;
const WAITING: Line[] = [
  [span("Waiting for an agent.", "strong")],
  [span("Start Claude Code or Codex in this folder, or follow other traces with agentwatch live logs/", "muted")],
];

export const isIdle = ({ modified }: Shown, now: number): boolean => now - modified >= AWAY;

export function state({ modified }: Shown, doing: string | null, now: number): Span {
  const idle = now - modified;
  if (idle < LIVE) return span(`● ${doing ?? "live"}`, "good");
  if (idle >= AWAY) return span(`idle ${duration(idle / 1000)}`, "muted");
  return doing ? span(`● ${doing} ${duration(idle / 1000)}`, "good") : span(`● your turn ${duration(idle / 1000)}`, "human");
}

function header(shown: Shown, doing: string | null, now: number): Line {
  const { project, name, position, total } = shown;
  return [
    span(project, "strong"),
    span(` · ${short(name)} · `, "muted"),
    state(shown, doing, now),
    ...(total > 1 ? [span(` · ${position} of ${total}`, "muted")] : []),
  ];
}

const patternLines = ({ patterns }: Scene, query: string | null): Line[] =>
  patterns.map(({ name, policy, count }, index) => [
    span(`${index + 1} `, "strong"),
    { ...span(`${name} ×${count}`, "fail"), ...(policy === query ? { marked: true } : {}) },
  ]);

function searchLine({ search }: Scene): Line[] {
  if (!search) return [];
  return [[span(search.text), search.error ? span(`  ${search.error}`, "fail") : span(`  ${search.count} found`, "muted")]];
}

const centered = (line: number, room: number, end: number): number => Math.min(Math.max(0, line - Math.floor(room / 2)), end);

function topOf(top: Top, marked: number[], room: number, end: number): number {
  if (typeof top === "number") return Math.min(top, end);
  return top === "match" && marked.length ? centered(marked[marked.length - 1], room, end) : end;
}

export function draw({ shown, subject, query, form, top: wanted }: View, { columns, rows }: Size, now: number): Drawn {
  const found = subject ? scene(subject, columns, query, form) : null;
  const above = shown && found ? [header(shown, found.doing, now), found.summary, [], ...(found.heading ? [found.heading] : [])] : [];
  const patterns = found ? patternLines(found, query) : [];
  const search = found ? searchLine(found) : [];
  const room = Math.max(1, rows - above.length - patterns.length - search.length);
  const lines = found?.trace ?? WAITING;
  const end = Math.max(0, lines.length - room);
  const top = topOf(wanted, found?.marked ?? [], room, end);
  return { above, body: lines.slice(top, top + room), patterns, search, scene: found, top, room, end };
}

export const scrolled = (view: View, line: number, { end }: Drawn): View => ({ ...view, top: line >= end ? "tail" : Math.max(0, line) });

export const searched = (view: View, query: string | null): View => ({ ...view, query, top: query ? "match" : "tail" });

export const other = ({ form }: View): Form => (form === "graph" ? "grammar" : "graph");

export const switched = (view: View): View => ({ ...view, form: other(view), top: view.query ? "match" : "tail" });

export function toggled(view: View, index: number, { scene: found }: Drawn): View {
  const pattern = found?.patterns[index];
  return pattern ? searched(view, pattern.policy === view.query ? null : pattern.policy) : view;
}

export function following(view: View, { scene: found, top, room, end }: Drawn): View {
  const starts = (found?.marked ?? []).map((line) => centered(line, room, end));
  return starts.length ? { ...view, top: starts.find((start) => start > top) ?? starts[0] } : view;
}

export function transcript(view: View, columns: number, now: number): Line[] {
  const { above, body, patterns } = draw(view, { columns, rows: Infinity }, now);
  return [...above, ...body, ...(patterns.length ? [[], ...patterns] : [])];
}
