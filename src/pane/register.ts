import type { Element, Engine, On, PaneEvent, Timer } from "claude-code";
import { START, draw, other, scrolled, searched, switched, toggled, type Drawn, type View } from "../text/screen";
import type { Line, Span, Tone } from "../text/line";
import { follow, type Files, type Followed } from "./transcript";

const PANE = "agentwatch";
const SEAT = { columns: 64, rows: 24 };
const REFRESH = 1_000;
const CONTROLS = 2;

const STYLES: Record<Tone, Record<string, unknown>> = {
  plain: {},
  strong: { bold: true },
  muted: { dimColor: true },
  fail: { color: "error" },
  good: { color: "success" },
  model: { color: "magenta" },
  tool: { color: "cyan" },
  look: { color: "cyan" },
  change: { color: "magenta" },
  run: { color: "blue" },
  agent: { color: "yellow" },
  human: { color: "blue" },
  code: {},
  _: {},
};

type State = {
  view: View;
  drawn: Drawn | null;
  timer: Timer | null;
  followed: { path: string; advance: () => Promise<Followed> } | null;
  isReading: boolean;
};

const state: State = { view: START, drawn: null, timer: null, followed: null, isReading: false };

const nameOf = (path: string): string => path.split(/[\\/]/).at(-1) ?? path;

function filesOf($: Engine): Files {
  return {
    stat: (path) => $.fs.stat(path),
    list: async (folder) => (await $.fs.list(folder)).map(({ name }) => name),
    read: async (path, offset, length) => Uint8Array.fromBase64((await $.fs.read(path, { as: "bytes", offset, length })).base64),
  };
}

async function refresh($: Engine): Promise<void> {
  if (state.isReading) return;
  state.isReading = true;
  try {
    const { transcriptPath: path } = await $.session.info();
    if (!path) return;
    if (state.followed?.path !== path) state.followed = { path, advance: follow(filesOf($), path) };
    const { subject, modified } = await state.followed.advance();
    const project = nameOf(await $.session.root());
    const name = nameOf(path).replace(/\.jsonl$/, "");
    state.view = { ...state.view, subject, shown: { project, name, modified, position: 1, total: 1 } };
  } catch {
    state.followed = null;
  } finally {
    state.isReading = false;
    $.ui.invalidate("ui.render");
  }
}

function start($: Engine): void {
  if (state.timer) return;
  state.timer = $.clock.every(REFRESH, () => void refresh($));
  void refresh($);
}

function change($: Engine, view: View): void {
  state.view = view;
  $.ui.invalidate("ui.render");
}

function pane($: Engine, event: PaneEvent, drawn: Drawn): Element {
  const { Box, Text, Button, Input } = $.ui.resolve(event);
  const words = (line: Line): Element[] => line.map((each: Span) => h(Text, { ...STYLES[each.tone], ...(each.marked ? { inverse: true } : {}) }, each.text));
  const row = (line: Line): Element => h(Text, { wrap: "truncate-end", mono: true }, line.length ? words(line) : " ");
  return h(
    Box,
    { flexDirection: "column" },
    [...drawn.above, ...drawn.body].map(row),
    drawn.patterns.map(([, { text, marked }], index) =>
      h(
        Button,
        { key: `pattern-${index}`, hotkey: String(index + 1), plain: true, onPress: () => change($, toggled(state.view, index, drawn)) },
        marked ? `${text} (shown)` : text,
      ),
    ),
    drawn.search.map(row),
    h(Button, { key: "form", hotkey: "g", plain: true, onPress: () => change($, switched(state.view)) }, `show the ${other(state.view)}`),
    h(Input, {
      key: "query",
      label: "find ",
      placeholder: "tool! -> model -> tool",
      submitLabel: "find",
      onSubmit: (text: string) => change($, searched(state.view, text.trim() || null)),
    }),
  );
}

export function register(on: On): void {
  on("session.start", async ($, event, next) => {
    await $.command.register({
      name: "agentwatch",
      description: "See what this session looked at, changed and ran, or find a pattern in it",
      argumentHint: "[pattern]",
      immediate: true,
    });
    return next(event);
  });

  on("command.run", { command: "agentwatch" }, async ($, { args }) => {
    if (args.trim()) change($, searched(state.view, args.trim()));
    await $.ui.open({ id: PANE, title: PANE, ...SEAT });
    return {};
  });

  on("ui.close", { id: PANE }, async (_, event, next) => {
    const closed = await next(event);
    state.timer?.cancel();
    state.timer = null;
    return closed;
  });

  on("ui.scroll", { requestId: PANE }, ($, { by }) => {
    if (state.drawn) change($, scrolled(state.view, state.drawn.top + by, state.drawn));
    return {};
  });

  on("ui.render", { component: "Pane", requestId: PANE }, async ($, event) => {
    start($);
    const { bodyColumns: columns, scroll } = event.props;
    state.drawn = draw(state.view, { columns, rows: scroll.bodyRows - CONTROLS }, await $.clock.now());
    return pane($, event, state.drawn);
  });
}
