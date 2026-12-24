import { emitKeypressEvents } from "node:readline";
import type { ReadStream, WriteStream } from "node:tty";
import { agents as table } from "../text/agents";
import { START, searched, transcript, type View } from "../text/screen";
import { SCREEN, isColored, paint, print } from "./ansi";
import { active, finder, follower, newest, shownOf, type Find, type Follow } from "./follow";
import { frame, press, type Framed, type Key, type Terminal } from "./keys";
import { policyOf, type Options } from "./options";
import type { Session } from "./sessions";

const REFRESH = 500;
const RESCAN = 5_000;
const COLUMNS = 100;
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

const isGone = (error: unknown): boolean => error instanceof Error && "code" in error && error.code === "ENOENT";

const isInteractive = (): boolean => process.stdin.isTTY && process.stdout.isTTY;
const columns = (): number => process.stdout.columns ?? COLUMNS;

const opened = (view: View, isListing: boolean): Terminal => ({ view, draft: null, isHelping: false, list: isListing ? { found: [], selected: 0 } : null });

export async function live(options: Options): Promise<number> {
  if (options.sources.length > 1) throw new Error("live follows one file or folder");
  const [find, follow] = [finder(options.sources), follower(options)];
  const view: View = { ...searched(START, policyOf(options) ?? null), form: options.grammar ? "grammar" : "graph" };
  if (isInteractive()) return watch(find, follow, process.stdin, process.stdout, opened(view, false));
  const found = find();
  const followed = await newest(found, follow);
  if (!followed) throw new Error("no runs found; name a file or folder of traces");
  print(transcript({ ...view, subject: followed.subject, shown: shownOf(followed.session, found) }, columns(), Date.now()));
  return 0;
}

export async function agents(options: Options): Promise<number> {
  if (options.sources.length) throw new Error("agents lists every session on this machine and takes no source");
  const follow = follower(options);
  if (isInteractive()) return watch(finder([]), follow, process.stdin, process.stdout, opened(START, true));
  print(table(await active(follow), columns(), Date.now()));
  return 0;
}

export function watch(find: Find, follow: Follow, input: ReadStream, output: WriteStream, start: Terminal = opened(START, false)): Promise<number> {
  const colored = isColored(output);
  let terminal = start;
  let found: Session[] = [];
  let pinned: string | null = null;
  let scanned = 0;
  let framed: Framed;
  let isReading = false;
  let isOpen = true;

  const redraw = () => {
    framed = frame(terminal, { columns: output.columns, rows: output.rows }, Date.now());
    output.write(`${SCREEN.home}${framed.lines.map((line) => `${paint(line, colored)}${SCREEN.clearLine}`).join("\r\n")}${SCREEN.clearBelow}`);
  };

  const list = async () => {
    const listed = await active(follow);
    const { list: shown } = terminal;
    if (shown) terminal = { ...terminal, list: { found: listed, selected: Math.min(shown.selected, Math.max(0, listed.length - 1)) } };
  };

  const update = async () => {
    if (terminal.list) return list();
    if (Date.now() - scanned >= RESCAN) [found, scanned] = [find(), Date.now()];
    const chosen = found.find(({ path }) => path === pinned);
    const followed = await (chosen ? follow(chosen) : newest(found, follow));
    if (followed) terminal = { ...terminal, view: { ...terminal.view, subject: followed.subject, shown: shownOf(followed.session, found) } };
  };

  const move = (by: number) => {
    const at = (terminal.view.shown?.position ?? 1) - 1;
    const next = Math.min(at + by, found.length - 1);
    pinned = next <= 0 ? null : found[next].path;
  };

  const open = (path: string) => {
    [found, scanned, pinned] = [[], 0, path];
    find = finder([path]);
  };

  return new Promise((done, fail) => {
    const close = () => {
      isOpen = false;
      clearInterval(timer);
      input.off("keypress", onKey).setRawMode(false).pause();
      output.off("resize", redraw).write(SCREEN.leave);
      for (const signal of SIGNALS) process.off(signal, quit);
    };
    const quit = () => {
      close();
      done(0);
    };
    const refresh = async () => {
      if (isReading) return;
      isReading = true;
      try {
        await update();
        if (isOpen) redraw();
      } catch (error) {
        if (isGone(error)) scanned = 0;
        else if (isOpen) {
          close();
          fail(error);
        }
      } finally {
        isReading = false;
      }
    };
    const onKey = (_: string | undefined, key: Key) => {
      const { action, terminal: next } = press(terminal, key, framed.drawn);
      const chosen = terminal.list?.found[terminal.list.selected];
      terminal = next;
      if (action === "quit") return quit();
      if (action === "open" && chosen) open(chosen.path);
      if (action === "older" || action === "newer") move(action === "older" ? 1 : -1);
      if (action) void refresh();
      redraw();
    };
    const timer = setInterval(() => void refresh(), REFRESH);
    emitKeypressEvents(input);
    input.setRawMode(true).resume().on("keypress", onKey);
    output.on("resize", redraw).write(SCREEN.enter);
    for (const signal of SIGNALS) process.on(signal, quit);
    redraw();
    void refresh();
  });
}
