import { HELP } from "../text/help";
import { clipped, span, type Line } from "../text/line";
import { draw, following, scrolled, searched, toggled, type Drawn, type Size, type View } from "../text/screen";

export type Key = { name?: string; sequence?: string; ctrl?: boolean };
type Action = "quit" | "newer" | "older";
export type Pressed = { terminal: Terminal; action?: Action };
export type Terminal = { view: View; draft: string | null; isHelping: boolean };
export type Framed = { drawn: Drawn; lines: Line[] };

const FOOTER = 2;
const HELPED = "/ search · ? help · q quit";

function keys({ query }: View, { patterns }: Drawn): string {
  const shown = patterns.length ? `${patterns.length > 1 ? `1-${patterns.length}` : "1"} show · ` : "";
  return `${query ? "n next · esc back" : "↑↓ scroll · ←→ session"} · ${shown}${HELPED}`;
}

export function frame({ view, draft, isHelping }: Terminal, { columns, rows }: Size, now: number): Framed {
  const drawn = draw(view, { columns, rows: rows - FOOTER }, now);
  const body = isHelping ? HELP.slice(0, drawn.room) : drawn.body;
  const blank = Array.from({ length: Math.max(0, drawn.room - body.length) + 1 }, (): Line => []);
  const footer: Line = draft === null ? [span(keys(view, drawn), "muted")] : [span("/ ", "strong"), span(draft), { ...span(" "), marked: true }];
  const lines = [...drawn.above, ...body, ...blank, ...drawn.patterns, ...drawn.search, footer];
  return { drawn, lines: lines.slice(0, rows).map((line) => clipped(line, columns)) };
}

export function press(terminal: Terminal, key: Key, drawn: Drawn): Pressed {
  const { view, draft } = terminal;
  if (key.ctrl) return { terminal, ...(key.name === "c" ? { action: "quit" } : {}) };
  if (draft !== null) return { terminal: typed(view, draft, key) };
  const on = (next: View): Pressed => ({ terminal: { view: next, draft, isHelping: false } });
  const to = (line: number) => on(scrolled(view, line, drawn));
  if (key.sequence === "/") return { terminal: { ...terminal, draft: "", isHelping: true } };
  if (key.sequence === "?") return { terminal: { ...terminal, isHelping: !terminal.isHelping } };
  switch (key.name) {
    case "q":
      return { terminal, action: "quit" };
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
    case "n":
      return on(following(view, drawn));
  }
  return on(toggled(view, Number(key.sequence) - 1, drawn));
}

function typed(view: View, draft: string, { name, sequence = "" }: Key): Terminal {
  const typing = (text: string | null): Terminal => ({ view, draft: text, isHelping: text !== null });
  if (name === "escape") return typing(null);
  if (name === "return") return { ...typing(null), view: searched(view, draft.trim() || null) };
  if (name === "backspace") return typing(draft.slice(0, -1));
  return typing(draft + (sequence >= " " ? sequence : ""));
}
