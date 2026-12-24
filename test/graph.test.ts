import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import tools from "../grammar/work.json";
import { stepCount } from "../src/grammar/ast";
import { trace } from "../src/grammar/trace";
import { read } from "../src/standards/read";
import { graph } from "../src/text/graph";
import { plain, width } from "../src/text/line";
import { latest, names } from "../src/text/names";
import { spoken, work } from "../src/text/work";

const SESSIONS = read(readFileSync(new URL("../docs/assets/sessions.jsonl", import.meta.url), "utf8"));
const COLUMNS = 80;

const drawn = (process: string, columns = COLUMNS) => graph(trace(process), columns).rows.map((row) => plain(row).replaceAll(/ {2,}/g, " | "));
const kinds = (process: string) => work(trace(process)).map(({ kind }) => kind);
const named = (process: string, columns = COLUMNS) => plain(names(work(trace(process)), columns));

describe("the kind of work", () => {
  it.each([
    ["Read", "look"],
    ["Edit", "change"],
    ["apply_patch", "change"],
    ["TodoWrite", "aside"],
    ["TaskUpdate", "aside"],
    ["Task", "run"],
    ["Bash", "run"],
    ["mcp__drive__searchFiles", "look"],
    ["Frobnicate", "run"],
  ])("of a tool named %s is %s", (name, kind) => {
    expect(kinds(`tool.${name}`)).toEqual([kind]);
  });

  it("tells a command that looks from one that runs", () => {
    expect(kinds('tool.Bash@"git diff" -> tool.Bash@"git push" -> tool.Bash@cat! -> tool')).toEqual(["look", "run", "look", "run"]);
  });

  it("shows bookkeeping only when it fails", () => {
    expect(kinds("tool.TodoWrite -> tool.TodoWrite!")).toEqual(["aside", "run"]);
  });

  it("lists each word once", () => {
    const words = Object.values(tools.tools).flat();
    expect(new Set(words).size).toBe(words.length);
  });

  it("leaves out a model step that leads to a call, and keeps it with that call", () => {
    const found = work(trace("human -> model -> tool.Read -> model -> agent{ model } -> model! -> tool.Read -> model"));
    expect(found.map(({ kind, steps }) => [kind, steps])).toEqual([
      ["human", [0]],
      ["look", [1, 2]],
      ["agent", [3, 4]],
      ["answer", [5]],
      ["run", [6]],
      ["look", [7]],
      ["answer", [8]],
    ]);
  });

  it("is said in words", () => {
    const [file, code] = work(trace('tool.Read@"src/app.ts" -> code'));
    expect([spoken(file.step), spoken(code.step)]).toEqual(["Read app.ts", "code"]);
  });
});

describe("the names of work", () => {
  it("put failures first, then files, then what happened most", () => {
    expect(named('tool.Bash@ls -> tool.Bash@ls -> tool.Read@"src/a.ts" -> tool.Read@"src/b.ts" -> tool.Read@"src/b.ts" -> tool.Read@c!')).toBe(
      "c ✗, b.ts 2, a.ts, ls 2",
    );
  });

  it("say how often it failed, and whether it then worked", () => {
    expect(named("tool.Bash@make! -> tool.Bash@make!")).toBe("make ✗2");
    expect(named("tool.Bash@make! -> tool.Bash@make")).toBe("make ✗ ✓");
    expect(named("tool.Bash@make! -> tool.Bash@make -> tool.Bash@make!")).toBe("make ✗2");
    expect(named("tool.Bash@make! -> agent{ tool.Bash@make }")).toBe("make ✗");
  });

  it("count what does not fit, and never cut a sign", () => {
    expect(named("tool.a -> tool.b -> tool.c", 7)).toBe("a, +2");
    expect(named('tool.Bash@"a-long-command"!', 8)).toBe("a-lon… ✗");
  });

  it("start with what a search found", () => {
    expect(plain(names(work(trace("tool.a! -> tool.b -> tool.c")), 8, new Set([2])))).toBe("c, +2");
  });

  it("sum up the latest prompt by what it changed and ran", () => {
    const summed = (process: string) => plain(latest(trace(process), COLUMNS));
    expect(summed("human -> tool.Edit@old -> human -> tool.Read@b -> tool.Bash@make! -> tool.Edit@a")).toBe("make ✗, a");
    expect(summed("human -> tool.Edit@old -> human -> tool.Read@b -> model")).toBe("b");
    expect(summed("human -> tool.Edit@old -> human -> model")).toBe("answered");
    expect(latest(trace("human"), COLUMNS)).toEqual([]);
  });
});

describe("the graph", () => {
  it("puts what was looked at, changed and ran in columns, with totals", () => {
    const { heading, rows } = graph(trace("human -> tool.Read@a -> tool.Edit@b -> tool.Edit@b -> tool.Bash@make"), 66);
    expect([heading, ...rows].map(plain)).toEqual([
      "      looked at 1         changed 2           ran 1",
      "❯ 1   a                   b 2                 make",
    ]);
  });

  it("starts a row for each prompt, and for a change after a run", () => {
    expect(drawn("human -> tool.Edit@a -> tool.Bash@make! -> tool.Read@a -> tool.Edit@a -> tool.Bash@make -> model -> human -> model -> human")).toEqual([
      "❯ 1 | a | a | make ✗",
      "│ | a | make ✓",
      "❯ 2 | answered",
      "❯ 3",
    ]);
  });

  it("branches into agents, at the same time or one by one, and inside each other", () => {
    expect(
      drawn(
        "human -> tool.Read -> (agent.a{ tool.Read } || agent.b{ tool.Edit -> agent.c{ human -> tool.Bash } -> model }! || agent.d) -> tool.Edit -> agent -> agent.e",
      ),
    ).toEqual(["❯ 1 | Read", "├┬ a | Read", "│├ ✗ b | Edit", "││ ├─ c", "││ │ | ❯ | Bash", "││ │ | answered", "│╰ d", "│ | Edit", "├─ agent", "├─ e"]);
  });

  it("branches into any step with steps of its own", () => {
    expect(drawn("code.pipeline{ tool.Read -> tool.Edit }")).toEqual(["├─ pipeline | Read | Edit"]);
  });

  it("draws every step of real sessions once, within the width, in far fewer rows than steps", () => {
    const runs = SESSIONS.map(({ process }) => trace(process));
    for (const run of runs) {
      for (const columns of [57, COLUMNS]) {
        const { heading, rows } = graph(run, columns);
        const places = rows.flat().flatMap(({ steps = [] }) => steps);
        expect(places.sort((a, b) => a - b)).toEqual(Array.from({ length: stepCount(run) }, (_, index) => index));
        expect(Math.max(...[heading, ...rows].map(width))).toBeLessThanOrEqual(columns);
      }
    }
    const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
    expect(total(runs.map((run) => graph(run, COLUMNS).rows.length)) * 8).toBeLessThan(total(runs.map(stepCount)));
  });
});
