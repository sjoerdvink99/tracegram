import { mkdirSync, mkdtempSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import type { ReadStream, WriteStream } from "node:tty";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { follower } from "../src/cli/follow";
import { frame, press, type Pressed, type Terminal } from "../src/cli/keys";
import { watch } from "../src/cli/live";
import { everySession, projectOf, sessions, sessionsOf, touched } from "../src/cli/sessions";
import { parsePolicy } from "../src/grammar/parse";
import { EXAMPLES } from "../src/text/help";
import { plain } from "../src/text/line";
import { START } from "../src/text/screen";

const process30 = Array.from({ length: 30 }, (_, index) => `model -> tool.t${index}${index === 3 ? "!" : ""}`).join(" -> ");
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[?\\d;]*[A-Za-z]`, "g");
const shown = { project: "app", name: "session", modified: 0, position: 1, total: 1 };
const size = { columns: 64, rows: 14 };
const start: Terminal = {
  view: { ...START, form: "grammar", shown, subject: { run: { id: "r", process: process30, time: [] }, others: [] } },
  draft: null,
  isHelping: false,
  list: null,
};

const after = (terminal: Terminal, ...keys: ({ name?: string; sequence?: string; ctrl?: boolean } | string)[]) =>
  keys.reduce<Pressed>(
    ({ terminal: now }, key) =>
      press(now, typeof key === "string" ? { sequence: key, name: /^[a-z]$/.test(key) ? key : undefined } : key, frame(now, size, 0).drawn),
    { terminal },
  );

const text = (terminal: Terminal) => frame(terminal, size, 0).lines.map(plain);

describe("keys", () => {
  it("fills the terminal exactly and names its keys", () => {
    for (const rows of [3, 12, 60]) expect(frame(start, { columns: 64, rows }, 0).lines).toHaveLength(rows);
    expect(text(start).at(-1)).toBe("←→ session · g graph · / search · a agents · ? help · q quit");
    expect(text(start).every((line) => line.length <= 64)).toBe(true);
  });

  it("scrolls by a line, a page and to either end", () => {
    const { top, room, end } = frame(start, size, 0).drawn;
    expect(after(start, { name: "up" }).terminal.view.top).toBe(top - 1);
    expect(after(start, { name: "up" }, { name: "down" }).terminal.view.top).toBe("tail");
    expect(after(start, { name: "pageup" }).terminal.view.top).toBe(top - room);
    expect(after(start, { name: "home" }).terminal.view.top).toBe(0);
    expect(after(start, { name: "home" }, { name: "pagedown" }).terminal.view.top).toBe(room);
    expect(after(start, { name: "home" }, { name: "end" }).terminal.view.top).toBe("tail");
    expect(end).toBe(top);
  });

  it("types, corrects, runs, repeats and clears a query", () => {
    const { terminal: typing } = after(start, "/", "t", "o", "o", "l", "?", { name: "backspace", sequence: "\u007f" }, "!");
    expect(typing.draft).toBe("tool!");
    expect(text(typing).at(-1)).toBe("/ tool!");
    const { terminal: found } = after(typing, { name: "return", sequence: "\r" });
    expect(found).toMatchObject({ draft: null, view: { query: "tool!", top: "match" } });
    expect(text(found)).toContain("tool!  1 found");
    expect(after(found, "n").terminal.view.top).toBeTypeOf("number");
    expect(after(found, { name: "escape" }).terminal.view.query).toBeNull();
    expect(after(typing, { name: "escape" }).terminal).toMatchObject({ draft: null, view: { query: null } });
    expect(after(start, "/", { name: "return", sequence: "\r" }).terminal.view.query).toBeNull();
  });

  it("shows examples of queries while typing and on request", () => {
    for (const terminal of [after(start, "?").terminal, after(start, "/").terminal]) expect(text(terminal).join("\n")).toContain("a tool call that failed");
    expect(after(start, "?", "?").terminal.isHelping).toBe(false);
    expect(after(start, "?", { name: "escape" }).terminal.isHelping).toBe(false);
    for (const [query] of EXAMPLES) expect(() => parsePolicy(query)).not.toThrow();
  });

  it("switches between the graph and the grammar", () => {
    const { terminal } = after(start, "g");
    expect(text(terminal).join("\n")).toMatch(/│ +t3 ✗, t0, t1, \+27/);
    expect(after(terminal, "g").terminal.view.form).toBe("grammar");
  });

  it("quits, switches sessions and ignores the rest", () => {
    expect(after(start, "q").action).toBe("quit");
    expect(after(start, { name: "c", ctrl: true }).action).toBe("quit");
    expect(after(start, { name: "z", ctrl: true }).action).toBeUndefined();
    expect([after(start, { name: "left" }).action, after(start, { name: "right" }).action]).toEqual(["older", "newer"]);
    expect(after(start, "9").terminal.view).toEqual(start.view);
  });
});

describe("watch", () => {
  let folder: string;
  let input: PassThrough;
  let written: string[];
  let raw: boolean[];

  const at = (name: string) => join(folder, name);
  const save = (name: string, process: string, seconds: number) => {
    writeFileSync(at(name), JSON.stringify({ process }));
    utimesSync(at(name), seconds, seconds);
  };
  const output = () => {
    const stream = Object.assign(new PassThrough(), { isTTY: true, columns: 60, rows: 14 });
    stream.on("data", (data: Buffer) => written.push(data.toString()));
    return stream as unknown as WriteStream;
  };
  const screen = () => (written.at(-1) ?? "").replaceAll(ANSI, "");
  const open = (follow = follower({ sources: [] })) => watch(() => sessions(folder), follow, input as unknown as ReadStream, output());

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "agentwatch-live-"));
    [written, raw] = [[], []];
    input = Object.assign(new PassThrough(), {
      setRawMode(this: PassThrough, mode: boolean) {
        raw.push(mode);
        return this;
      },
    });
  });

  afterEach(() => rmSync(folder, { recursive: true }));

  it("follows the newest session as it grows, moves between sessions and leaves the terminal clean", async () => {
    save("old.jsonl", "human -> model -> tool.old", 1);
    save("new.jsonl", "human -> model", 2);
    const done = open();
    await vi.waitFor(() => expect(screen()).toContain("· new ·"));
    save("new.jsonl", "human -> model -> tool.grown", 3);
    await vi.waitFor(() => expect(screen()).toContain("grown"), 3000);
    input.write("\u001b[D");
    await vi.waitFor(() => expect(screen()).toContain("old"), 3000);
    input.write("\u001b[D");
    input.write("\u001b[C");
    await vi.waitFor(() => expect(screen()).toContain("grown"), 3000);
    input.write("q");
    expect(await done).toBe(0);
    expect(written.at(-1)).toBe("\u001b[?25h\u001b[?1049l");
    expect(raw).toEqual([true, false]);
  });

  it("waits for a first session, and outlives one that disappears", async () => {
    const done = open();
    await vi.waitFor(() => expect(screen()).toContain("Waiting for an agent."));
    input.write("\u001b[D");
    input.write("\u0003");
    expect(await done).toBe(0);

    save("a.jsonl", "human -> tool.first", 1);
    save("b.jsonl", "human -> tool.second", 2);
    const again = open();
    await vi.waitFor(() => expect(screen()).toContain("second"));
    renameSync(at("b.jsonl"), at("b.gone"));
    await vi.waitFor(() => expect(screen()).toContain("first"), 3000);
    input.write("q");
    expect(await again).toBe(0);
  });

  it("keeps showing the session at work when a new one holds no turns yet", async () => {
    save("old.jsonl", "human -> tool.older", 1);
    save("work.jsonl", "human -> tool.working", 2);
    writeFileSync(at("empty.jsonl"), "");
    const done = open();
    await vi.waitFor(() => expect(screen()).toContain("working"));
    input.write("\u001b[D");
    await vi.waitFor(() => expect(screen()).toContain("older"), 3000);
    input.write("q");
    expect(await done).toBe(0);
  });

  it("restores the terminal and fails when records cannot be read", async () => {
    save("a.jsonl", "human", 1);
    await expect(open(() => Promise.reject(new TypeError("bad mapping")))).rejects.toThrow("bad mapping");
    expect(written.at(-1)).toBe("\u001b[?25h\u001b[?1049l");
  });
});

describe("sessions", () => {
  const home = mkdtempSync(join(tmpdir(), "agentwatch-home-"));

  beforeEach(() => {
    vi.stubEnv("CLAUDE_CONFIG_DIR", join(home, "claude"));
    vi.stubEnv("CODEX_HOME", join(home, "codex"));
  });

  afterEach(() => vi.unstubAllEnvs());

  it("finds none where no agent ran", () => {
    expect([sessionsOf("/work/app"), everySession()]).toEqual([[], []]);
  });

  it("lists the sessions of a folder newest first, without sub-agents, and names their project", () => {
    const folder = join(home, "claude", "projects", "-work-app");
    mkdirSync(join(folder, "one", "subagents"), { recursive: true });
    writeFileSync(join(folder, "one.jsonl"), '{"cwd":"/work/app"}\n');
    writeFileSync(join(folder, "two.jsonl"), "{}\n");
    writeFileSync(join(folder, "notes.txt"), "");
    writeFileSync(join(folder, "one", "subagents", "agent-a.jsonl"), "{}\n");
    utimesSync(join(folder, "one.jsonl"), 1, 1);
    const found = sessionsOf("/work/app/deep/inside");
    expect(found.map(({ name }) => name)).toEqual(["two", "one"]);
    expect(found.map(projectOf)).toEqual(["-work-app", "app"]);
    expect(projectOf(found[1])).toBe("app");
    expect(everySession()).toEqual(found);
    expect(touched(found[1].path).modified).toBe(statSync(join(folder, "one", "subagents", "agent-a.jsonl")).mtimeMs);
  });
});
