import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { emitKeypressEvents } from "node:readline";
import type { ReadStream, WriteStream } from "node:tty";
import type { TracedRun } from "../standards/runs";
import { subjectOf, type Subject } from "../text/scene";
import { START, searched, transcript, type Shown, type View } from "../text/screen";
import { SCREEN, isColored, paint, print } from "./ansi";
import { frame, press, type Framed, type Key, type Terminal } from "./keys";
import { mappingOf, policyOf, type Options } from "./options";
import { everySession, neighbors, projectOf, sessions, sessionsOf, touched, type Session } from "./sessions";
import { runs } from "./sources";

const REFRESH = 500;
const RESCAN = 5_000;
const COLUMNS = 100;
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

type Find = () => Session[];
type Read = (path: string) => Promise<TracedRun | null>;
type Followed = { session: Session; subject: Subject | null };
type Follow = (session: Session) => Promise<Followed>;

function finder([source]: string[]): Find {
  if (source === undefined) {
    return () => {
      const found = sessionsOf(process.cwd());
      return found.length ? found : everySession();
    };
  }
  const path = resolve(source);
  if (existsSync(path)) return () => sessions(path);
  const named = [...sessionsOf(process.cwd()), ...everySession()].find(({ name }) => name.startsWith(source));
  if (!named) throw new Error(`no such session, file or folder: ${source}`);
  return () => sessions(named.path);
}

function reader(options: Options): Read {
  const mapping = mappingOf(options);
  return async (path) => (await runs(path, mapping)).at(-1) ?? null;
}

function follower(read: Read): Follow {
  const known = new Map<string, { version: string; run: TracedRun | null }>();
  let earlier: Subject | null = null;
  const latest = async (path: string, version: string) => {
    const seen = known.get(path);
    if (seen?.version === version) return seen.run;
    const run = await read(path);
    known.set(path, { version, run });
    return run;
  };
  return async (session) => {
    const { path } = session;
    const { version, modified } = touched(path);
    const run = await latest(path, version);
    const others: TracedRun[] = [];
    for (const other of neighbors(path, modified)) {
      const found = await latest(other, touched(other).version);
      if (found) others.push(found);
    }
    const subject = run && subjectOf(earlier, run, others);
    earlier = subject ?? earlier;
    return { session: { ...session, modified }, subject };
  };
}

async function newest(found: Session[], follow: Follow): Promise<Followed | null> {
  for (const session of found) {
    const followed = await follow(session);
    if (followed.subject) return followed;
  }
  return null;
}

const isGone = (error: unknown): boolean => error instanceof Error && "code" in error && error.code === "ENOENT";

const shownOf = (session: Session, found: Session[]): Shown => ({
  project: projectOf(session),
  name: session.name,
  modified: session.modified,
  position: found.findIndex(({ path }) => path === session.path) + 1,
  total: found.length,
});

export async function live(options: Options): Promise<number> {
  if (options.sources.length > 1) throw new Error("live follows one file or folder");
  const [find, read] = [finder(options.sources), reader(options)];
  const view = searched(START, policyOf(options) ?? null);
  if (process.stdin.isTTY && process.stdout.isTTY) return watch(find, read, process.stdin, process.stdout, view);
  return printed(find(), read, view);
}

async function printed(found: Session[], read: Read, view: View): Promise<number> {
  const followed = await newest(found, follower(read));
  if (!followed) throw new Error("no runs found; name a file or folder of traces");
  const { session, subject } = followed;
  const shown = shownOf(session, found);
  print(transcript({ ...view, subject, shown }, process.stdout.columns ?? COLUMNS, Date.now()));
  return 0;
}

export function watch(find: Find, read: Read, input: ReadStream, output: WriteStream, view: View = START): Promise<number> {
  const colored = isColored(output);
  const follow = follower(read);
  let terminal: Terminal = { view, draft: null, isHelping: false };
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

  const show = (changes: Partial<View>) => {
    terminal = { ...terminal, view: { ...terminal.view, ...changes } };
  };

  const update = async () => {
    if (Date.now() - scanned >= RESCAN) [found, scanned] = [find(), Date.now()];
    const chosen = found.find(({ path }) => path === pinned);
    const followed = await (chosen ? follow(chosen) : newest(found, follow));
    if (followed) show({ subject: followed.subject, shown: shownOf(followed.session, found) });
  };

  const move = (by: number) => {
    const at = (terminal.view.shown?.position ?? 1) - 1;
    const next = Math.min(at + by, found.length - 1);
    pinned = next <= 0 ? null : found[next].path;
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
      terminal = next;
      if (action === "quit") return quit();
      if (action) {
        move(action === "older" ? 1 : -1);
        void refresh();
      }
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
