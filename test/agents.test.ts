import { mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import type { ReadStream, WriteStream } from "node:tty";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { find } from "../src/cli/find";
import { follower } from "../src/cli/follow";
import { guard } from "../src/cli/guard";
import { install } from "../src/cli/install";
import { frame, press, type Terminal } from "../src/cli/keys";
import { agents, watch } from "../src/cli/live";
import { trace } from "../src/grammar/trace";
import { steps } from "../src/grammar/ast";
import { commandOf } from "../src/standards/commands";
import { agents as table, type Agent } from "../src/text/agents";
import { bar, height, plain, width } from "../src/text/line";
import { failures } from "../src/text/patterns";
import { START } from "../src/text/screen";
import { strip } from "../src/text/strip";

const cells = (process: string, columns: number, hits?: Set<number>) =>
  strip(
    steps(trace(process)).map(([step]) => step),
    columns,
    hits,
  );

const agent = (name: string, process: string, modified: number, others: string[] = []): Agent & { path: string } => ({
  path: `/${name}`,
  shown: { project: "app", name, modified, position: 1, total: 1 },
  subject: { run: { id: name, process, time: [] }, others: others.map((other, index) => ({ id: `o${index}`, process: other, time: [] })) },
});

describe("commands in shell steps", () => {
  it.each([
    ["npm run test -- --watch", "npm run test"],
    ["cd app && npm test", "npm test"],
    ["TOKEN=secret curl -H 'x: y' https://example.org", "curl"],
    ["git -C /private/folder status", "git"],
    ["python -m pytest tests", "python pytest"],
    ["(PORT=1 npx vite)", "npx vite"],
    ["/usr/local/bin/node build.mjs", "node"],
    ["sudo env A=1 make test", "make test"],
    ["echo 'a; rm b' | wc", "wc"],
    ["cd app", "cd"],
    ["./$secret", null],
    ["", null],
  ])("reads %s as %s", (command, expected) => {
    expect(commandOf({ command })).toBe(expected);
  });

  it("reads lists of arguments, and nothing from other input", () => {
    expect(commandOf({ command: ["bash", "-lc", "cargo build"] })).toBe("cargo build");
    expect(commandOf({ cmd: ["ls", "-l"] })).toBe("ls");
    expect([commandOf({}), commandOf("ls"), commandOf({ command: ["bash", "-lc"] })]).toEqual([null, null, null]);
  });
});

describe("what is drawn", () => {
  it("bars fill their columns in eighths, and never hide what is there", () => {
    expect([bar(1, 4), bar(0.5, 4), bar(0.001, 4), bar(0, 4)]).toEqual(["████", "██  ", "▏   ", "    "]);
    expect([height(1), height(0.5), height(0.001), height(0)]).toEqual(["█", "▄", "▁", " "]);
  });

  it("the strip gives each step a cell, or each cell its most notable step", () => {
    expect(plain(cells("human -> model -> tool.a -> code -> agent{ model } -> tool.b!", 20))).toBe("┃▁▅▃█▁✗");
    expect(plain(cells("model -> tool -> model -> tool! -> human -> model", 3))).toBe("▅✗┃");
    expect(plain(cells(Array.from({ length: 500 }, () => "model").join(" -> "), 40))).toHaveLength(40);
  });

  it("the strip marks what a search found", () => {
    expect(cells("tool.a -> tool.b -> tool.c", 10, new Set([1])).map(({ text, marked }) => [text, Boolean(marked)])).toEqual([
      ["▅", false],
      ["▅", true],
      ["▅", false],
    ]);
  });
});

describe("recovery", () => {
  it.each([
    ["tool.a@x! -> model -> tool.a@x", [true]],
    ["tool.a@x! -> model -> tool.a@y", [false]],
    ["tool.a! -> model -> tool.a", [true]],
    ["tool.a@x! -> tool.a@x! -> tool.a@x", [true, true]],
    ["tool.a@x -> tool.a@x!", [false]],
    ["model! -> tool.a", []],
  ])("of %s is %j", (process, expected) => {
    expect(failures(trace(process)).map(({ isRecovered }) => isRecovered)).toEqual(expected);
  });
});

describe("the agents screen", () => {
  const now = 10_000_000;
  const found = [agent("aaaaaaaa", 'model -> tool.Edit@"a.ts"', now, ['tool.Edit@"a.ts"']), agent("bbbbbbbb", "human -> model -> tool.b!", 0)];

  it("shows each agent on a line, within the width", () => {
    const lines = table(found, 100, now, 1);
    expect(lines.map(plain)).toEqual(expect.arrayContaining(["1 agent active · 1 idle"]));
    expect(plain(lines[3])).toMatch(/^ {2}app +aaaaaaaa +● tool\.Edit@"a\.ts" +▁▅ +2 *$/);
    expect(plain(lines[4])).toMatch(/^› app +bbbbbbbb +idle 3h +┃▁✗ +3 +1$/);
    expect(lines.slice(2, 5).every((line) => width(line) <= 100)).toBe(true);
    expect(table(found, 80, now, 1).every((line) => width(line) <= 80)).toBe(true);
    expect(plain(table([], 100, now)[0])).toBe("No agents yet.");
  });

  it("names the agents that collide", () => {
    const edits = (id: string, start: number) => ({
      id,
      process: 'tool.Edit@"a.ts" -> tool.Edit@"a.ts"',
      time: [start, start + 20].map((from): [number, number] => [from, from + 1]),
    });
    const [quiet] = found;
    const colliding = { ...quiet, subject: { run: edits("one", 100), others: [edits("two", 110)] } };
    expect(plain(table([colliding], 100, now).at(-1) ?? [])).toBe("✗ two agents change one file at once · app · aaaaaaaa");
    expect(table([quiet], 100, now).at(-1)?.[0].text).not.toBe("✗ ");
  });

  it("is a list to choose from", () => {
    const listing: Terminal = { view: START, draft: null, isHelping: false, list: { found, selected: 0 } };
    const drawn = frame(listing, { columns: 100, rows: 12 }, now);
    expect(drawn.lines).toHaveLength(12);
    const on = (name: string, from = listing) => press(from, { name }, drawn.drawn);
    expect(on("up").terminal.list?.selected).toBe(0);
    expect(on("down", on("down").terminal).terminal.list?.selected).toBe(1);
    expect(on("return")).toMatchObject({ action: "open", terminal: { list: null } });
    expect(on("escape")).toMatchObject({ action: "list", terminal: { list: null } });
    expect(on("q").action).toBe("quit");
    expect(on("x")).toEqual({ terminal: listing });
    expect(on("a", { ...listing, list: null }).terminal.list).toEqual({ found: [], selected: 0 });
  });
});

describe("in a home of its own", () => {
  let home: string;
  let printed: string[];

  const save = (name: string, process: string, seconds: number) => {
    const project = join(home, "projects", "-work-app");
    mkdirSync(project, { recursive: true });
    writeFileSync(join(project, `${name}.jsonl`), JSON.stringify({ process }));
    utimesSync(join(project, `${name}.jsonl`), seconds, seconds);
  };

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "agentwatch-agents-"));
    printed = [];
    vi.stubEnv("CLAUDE_CONFIG_DIR", home);
    vi.stubEnv("CODEX_HOME", join(home, "codex"));
    vi.spyOn(console, "log").mockImplementation((line: string) => void printed.push(line));
    vi.spyOn(process, "cwd").mockReturnValue(home);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("prints every agent once when there is no terminal", async () => {
    save("one", "human -> model", 1);
    save("two", "human -> tool!", 2);
    expect(await agents({ sources: [] })).toBe(0);
    expect(printed[0]).toBe("0 agents active · 2 idle");
    expect(printed.slice(3).map((line) => line.trim().split(/ +/)[1])).toEqual(["two", "one"]);
    await expect(agents({ sources: ["x"] })).rejects.toThrow("takes no source");
  });

  it("opens the agent that is chosen, and comes back", async () => {
    save("one", "human -> tool.first", 1);
    save("two", "human -> tool.second", 2);
    const written: string[] = [];
    const output = Object.assign(new PassThrough(), { isTTY: true, columns: 100, rows: 14 });
    output.on("data", (data: Buffer) => written.push(data.toString()));
    const input = Object.assign(new PassThrough(), { setRawMode: () => input });
    const list: Terminal = { view: START, draft: null, isHelping: false, list: { found: [], selected: 0 } };
    const done = watch(() => [], follower({ sources: [] }), input as unknown as ReadStream, output as unknown as WriteStream, list);
    const shows = (text: string) => vi.waitFor(() => expect(written.at(-1)).toContain(text), 3000);
    await shows("two");
    input.write("\u001b[B");
    input.write("\r");
    await shows("tool.first");
    input.write("a");
    await shows("2 idle");
    input.write("q");
    expect(await done).toBe(0);
  });

  it("counts what a query found", async () => {
    save("one", "tool.a -> tool.b -> tool.a -> tool.a", 1);
    save("many", Array.from({ length: 30 }, (_, index) => `tool.t${index}`).join(" -> "), 1);
    await find({ sources: ["tool.$x", join(home, "projects", "-work-app", "one.jsonl")], count: true });
    expect(printed).toEqual(["████████████████      3  75.0%  tool.a", "█████▍                1  25.0%  tool.b", "4 matches in 1 of 1 run"]);
    await find({ sources: ["tool", join(home, "projects", "-work-app", "many.jsonl")], count: true });
    expect(printed).toContain("and 10 more");
  });

  it("installs the guard once, and keeps the settings that were there", async () => {
    const path = join(home, ".claude", "settings.json");
    const settings = () =>
      JSON.parse(readFileSync(path, "utf8")) as { model?: string; hooks: { PreToolUse: { matcher: string; hooks: { command: string }[] }[] } };
    expect(await guard({ sources: [], install: true })).toBe(0);
    expect(printed[0]).toContain(path);
    expect(settings().hooks.PreToolUse).toEqual([{ matcher: "Edit|Write", hooks: [{ type: "command", command: "npx -y agentwatch guard" }] }]);
    const other = { matcher: "Bash", hooks: [{ type: "command", command: "mine" }] };
    writeFileSync(path, JSON.stringify({ model: "x", hooks: { PreToolUse: [other, ...settings().hooks.PreToolUse] } }));
    install({ sources: [], policy: "no tool.$x's", deny: true }, home);
    expect(settings().model).toBe("x");
    expect(settings().hooks.PreToolUse).toEqual([
      other,
      { matcher: "*", hooks: [{ type: "command", command: "npx -y agentwatch guard --policy 'no tool.$x'\\''s' --deny" }] },
    ]);
    await expect(guard({ sources: [], install: true, policy: "no tol" })).rejects.toThrow("unknown actor");
    for (const broken of ["[]", "{"]) {
      writeFileSync(path, broken);
      expect(() => install({ sources: [] }, home)).toThrow("does not hold a JSON object");
    }
  });
});
