import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isColored, paint } from "../src/cli/ansi";
import { check } from "../src/cli/check";
import { find } from "../src/cli/find";
import { live } from "../src/cli/live";
import { parsed, type Options } from "../src/cli/options";
import { stats } from "../src/cli/stats";
import { span } from "../src/text/line";
import { PATTERNS } from "../src/text/patterns";

const folder = mkdtempSync(join(tmpdir(), "agentwatch-commands-"));
const home = join(folder, "home");
const at = (name: string) => join(folder, name);
const optionsOf = (...args: string[]): Options => {
  const { positionals, ...flags } = parsed(args);
  return { ...flags, sources: positionals };
};

let printed: string[];

beforeEach(() => {
  printed = [];
  vi.spyOn(console, "log").mockImplementation((line: string) => void printed.push(line));
  vi.spyOn(process, "cwd").mockReturnValue("/work/app");
  vi.stubEnv("CLAUDE_CONFIG_DIR", home);
  vi.stubEnv("CODEX_HOME", home);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

writeFileSync(at("runs.jsonl"), '{"id":"a","process":"model -> tool.x@a! -> model -> tool.x@a!"}\n{"id":"b","process":"human -> model"}\n');
writeFileSync(at("events.jsonl"), '{"run":"r","who":"tool","what":"grep"}\n');

describe("commands", () => {
  it("prints the last run of a file once when there is no terminal", async () => {
    expect(await live(optionsOf(at("runs.jsonl")))).toBe(0);
    expect(printed.slice(1)).toEqual(["2 steps", "", "      looked at 0                    changed 0                      ran 0", "❯ 1   answered"]);
    printed = [];
    await live(optionsOf(at("events.jsonl"), "--grammar", "--trace", '{"run":"run","actor":"who","name":"what"}'));
    expect(printed.at(-1)).toBe("tool.grep");
    mkdirSync(at("mixed"));
    writeFileSync(at("mixed/run.jsonl"), '{"id":"r","process":"tool.found"}\n');
    writeFileSync(at("mixed/started.jsonl"), "");
    await live(optionsOf(at("mixed"), "--grammar"));
    expect(printed.at(-1)).toBe("tool.found");
  });

  it("says when there is nothing to follow", async () => {
    await expect(live(optionsOf())).rejects.toThrow("no runs found");
    await expect(live(optionsOf(at("nowhere")))).rejects.toThrow("no such session, file or folder");
    await expect(live(optionsOf("a", "b"))).rejects.toThrow("live follows one file or folder");
    await expect(stats(optionsOf())).rejects.toThrow("no Claude Code or Codex sessions of this folder");
  });

  it("reads the sessions of the folder when no source is named", async () => {
    const project = join(home, "projects", "-work-app");
    mkdirSync(project, { recursive: true });
    for (const name of ["one", "two"]) writeFileSync(join(project, `${name}.jsonl`), '{"id":"same","process":"model -> tool.Read"}\n');
    expect(await stats(optionsOf())).toBe(0);
    expect(printed[0]).toBe("2 runs · 4 steps");
    await live(optionsOf("--grammar"));
    expect(printed.at(-1)).toBe("model -> tool.Read");
  });

  it("reads several sources, recent runs and runs without their files on request", async () => {
    writeFileSync(at("edits.jsonl"), '{"id":"a","process":"tool.edit@\\"a.ts\\"","time":[[1,2]]}\n{"id":"c","process":"tool.edit@\\"a.ts\\""}\n');
    const warned = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await check(optionsOf(at("runs.jsonl"), at("edits.jsonl"), "--policy", 'no tool@"a.ts"', "--json"));
    expect(JSON.parse(printed[0])).toMatchObject([{ run: "edits/a" }, { run: "c" }]);
    expect(warned).not.toHaveBeenCalled();
    expect(await check(optionsOf(at("edits.jsonl"), "--since", "7d", "--no-resources", "--policy", 'no tool@"a.ts"'))).toBe(0);
    expect(printed[1]).toBe('✓ no tool@"a.ts"');
    expect(warned).toHaveBeenCalledWith("agentwatch: kept 1 run without times");
  });

  it("finds a pattern in every run, as text or as JSON, and shows how to write one", async () => {
    expect(await find(optionsOf("tool!", at("runs.jsonl")))).toBe(0);
    expect(printed).toEqual(["a  tool.x@a!", "a  tool.x@a!", "2 matches in 1 of 2 runs"]);
    writeFileSync(at("dated.jsonl"), '{"id":"5e2d6f60-1111-4111-8111-111111111111","process":"tool.z","time":[[1.7e9,1.7e9]]}\n');
    await find(optionsOf("tool", at("dated.jsonl")));
    expect(printed[3]).toMatch(/^5e2d6f60 {2}2023-11-1\d \d\d:\d\d {2}tool\.z$/);
    expect(await find(optionsOf("agent", at("runs.jsonl"), "--json"))).toBe(1);
    expect(printed.at(-1)).toBe("[]");
    expect(await find(optionsOf("tool", at("runs.jsonl"), "--together"))).toBe(1);
    expect(printed.at(-1)).toBe("0 matches in 0 of 0 runs");
    expect(await find(optionsOf())).toBe(1);
    expect(printed.at(-1)).toContain("any step");
  });

  it("opens one session by the start of its name, at a pattern", async () => {
    const project = join(home, "projects", "-elsewhere");
    mkdirSync(project, { recursive: true });
    writeFileSync(join(project, "1234abcd.jsonl"), '{"id":"s","process":"human -> tool.y!"}\n');
    expect(await live(optionsOf("1234", "--grammar", "--policy", "tool!"))).toBe(0);
    expect(printed.at(-1)).toBe("human -> tool.y!");
  });

  it("checks the built-in patterns or a policy, as text or as JSON", async () => {
    expect(await check(optionsOf(at("runs.jsonl")))).toBe(1);
    expect(printed.slice(1, 5)).toEqual([
      "✗ repeats what just failed · 1 of 2 runs (50.0%)",
      `  ${PATTERNS[1].advice}`,
      "  no tool.$x@$f! -> model -> tool.$x@$f!",
      "    a  tool.x@a! -> model -> tool.x@a!",
    ]);
    expect(await check(optionsOf(at("runs.jsonl"), "--policy", "human -> ...", "--json"))).toBe(1);
    expect(JSON.parse(printed.at(-1) ?? "")).toMatchObject([{ run: "a", clause: "human -> ..." }]);
    expect(await check(optionsOf(at("runs.jsonl"), "--policy", "no agent"))).toBe(0);
  });

  it("finds two sessions that change one file at once", async () => {
    mkdirSync(at("shared"));
    const session = (id: string, start: number) =>
      JSON.stringify({ id, process: 'tool.Edit@"a.ts" -> tool.Edit@"a.ts"', time: [start, start + 20].map((from) => [from, from + 1]) });
    writeFileSync(at("shared/one.jsonl"), session("one", 100));
    writeFileSync(at("shared/two.jsonl"), session("two", 110));
    expect(await check(optionsOf(at("shared")))).toBe(1);
    expect(printed[0]).toMatch(/^✗ two agents change one file at once/);
    expect(await find(optionsOf("agent.one || agent.two", at("shared"), "--together"))).toBe(0);
  });
});

describe("colors", () => {
  const line = [span("a", "tool"), { ...span("b"), marked: true }, span("c")];

  it("paints tones and matches in a terminal, and only there", () => {
    expect(paint(line, true)).toBe("\u001b[36ma\u001b[0m\u001b[7mb\u001b[0mc");
    expect(paint(line, false)).toBe("abc");
    vi.stubEnv("NO_COLOR", "");
    expect([isColored({ isTTY: true }), isColored({ isTTY: false })]).toEqual([true, false]);
    vi.stubEnv("NO_COLOR", "1");
    expect(isColored({ isTTY: true })).toBe(false);
  });
});
