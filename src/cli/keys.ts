import { agents, type Agent } from "../text/agents";
import { HELP } from "../text/help";
import { clipped, span, type Line } from "../text/line";
import { draw, following, other, scrolled, searched, switched, toggled, type Drawn, type Size, type View } from "../text/screen";

export type Key = { name?: string; sequence?: string; ctrl?: boolean };
type Action = "quit" | "newer" | "older" | "list" | "open";
type List = { found: (Agent & { path: string })[]; selected: number };
export type Pressed = { terminal: Terminal; action?: Action };
export type Terminal = { view: View; draft: string | null; isHelping: boolean; list: List | null };
export type Framed = { drawn: Drawn; lines: Line[] };

const FOOTER = 2;
const HELPED = "/ search · a agents · ? help · q quit";
const LISTED = "↑↓ choose · enter open · esc back · q quit";

function keys(view: View, { patterns }: Drawn): string {
  const shown = patterns.length ? `${patterns.length > 1 ? `1-${patterns.length}` : "1"} show · ` : "";
  return `${view.query ? "n next · esc back" : "←→ session"} · g ${other(view)} · ${shown}${HELPED}`;
}

export function frame({ view, draft, isHelping, list }: Terminal, { columns, rows }: Size, now: number): Framed {
  if (list) return listed(list, view, { columns, rows }, now);
  const drawn = draw(view, { columns, rows: rows - FOOTER }, now);
  const body = isHelping ? HELP.slice(0, drawn.room) : drawn.body;
  const blank = Array.from({ length: Math.max(0, drawn.room - body.length) + 1 }, (): Line => []);
  const footer: Line = draft === null ? [span(keys(view, drawn), "muted")] : [span("/ ", "strong"), span(draft), { ...span(" "), marked: true }];
  const lines = [...drawn.above, ...body, ...blank, ...drawn.patterns, ...drawn.search, footer];
  return { drawn, lines: lines.slice(0, rows).map((line) => clipped(line, columns)) };
}

function listed({ found, selected }: List, view: View, { columns, rows }: Size, now: number): Framed {
  const body = agents(found, columns, now, selected).slice(0, rows - 1);
  const blank = Array.from({ length: rows - 1 - body.length }, (): Line => []);
  return { drawn: draw(view, { columns, rows }, now), lines: [...body, ...blank, [span(LISTED, "muted")]].map((line) => clipped(line, columns)) };
}

function choose(terminal: Terminal, list: List, { name }: Key): Pressed {
  const at = (selected: number): Pressed => ({
    terminal: { ...terminal, list: { ...list, selected: Math.max(0, Math.min(selected, list.found.length - 1)) } },
  });
  switch (name) {
    case "q":
      return { terminal, action: "quit" };
    case "up":
      return at(list.selected - 1);
    case "down":
      return at(list.selected + 1);
    case "return":
      return { terminal: { ...terminal, list: null, view: searched({ ...terminal.view, subject: null, shown: null }, null) }, action: "open" };
    case "escape":
    case "a":
      return { terminal: { ...terminal, list: null }, action: "list" };
  }
  return { terminal };
}

export function press(terminal: Terminal, key: Key, drawn: Drawn): Pressed {
  const { view, draft } = terminal;
  if (key.ctrl) return { terminal, ...(key.name === "c" ? { action: "quit" } : {}) };
  if (terminal.list) return choose(terminal, terminal.list, key);
  if (draft !== null) return { terminal: typed(terminal, draft, key) };
  const on = (next: View): Pressed => ({ terminal: { ...terminal, view: next, isHelping: false } });
  const to = (line: number) => on(scrolled(view, line, drawn));
  if (key.sequence === "/") return { terminal: { ...terminal, draft: "", isHelping: true } };
  if (key.sequence === "?") return { terminal: { ...terminal, isHelping: !terminal.isHelping } };
  switch (key.name) {
    case "q":
      return { terminal, action: "quit" };
    case "a":
      return { terminal: { ...terminal, isHelping: false, list: { found: [], selected: 0 } }, action: "list" };
    case "up":
      return to(drawn.top - 1);
    case "down":
      return to(drawn.top + 1);
    case "pageup":
      return to(drawn.top - drawn.room);
    case "pagedown":
    case "space":
      return to(drawn.top + drawn.room);
    case "home":
      return to(0);
    case "end":
      return to(drawn.end);
    case "left":
      return { ...on({ ...view, top: "tail" }), action: "older" };
    case "right":
      return { ...on({ ...view, top: "tail" }), action: "newer" };
    case "escape":
      return on(searched(view, null));
    case "g":
      return on(switched(view));
    case "n":
      return on(following(view, drawn));
  }
  return on(toggled(view, Number(key.sequence) - 1, drawn));
}

function typed(terminal: Terminal, draft: string, { name, sequence = "" }: Key): Terminal {
  const typing = (text: string | null): Terminal => ({ ...terminal, draft: text, isHelping: text !== null });
  if (name === "escape") return typing(null);
  if (name === "return") return { ...typing(null), view: searched(terminal.view, draft.trim() || null) };
  if (name === "backspace") return typing(draft.slice(0, -1));
  return typing(draft + (sequence >= " " ? sequence : ""));
}
