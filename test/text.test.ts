import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "../src/grammar/parse";
import { print } from "../src/grammar/print";
import { trace } from "../src/grammar/trace";
import { read } from "../src/standards/read";
import { conforms, expression, random } from "./generate";
import { layout } from "../src/text/layout";
import { clipped, duration, plain, plural, span, width } from "../src/text/line";
import { PATTERNS, matches } from "../src/text/patterns";
import { scene, type Subject } from "../src/text/scene";
import { type View, START, draw, following, scrolled, searched, switched, toggled, transcript } from "../src/text/screen";
import { stats as table, summarized } from "../src/text/stats";
import type { Corpus } from "../src/text/findings";
import { together } from "../src/text/together";
import type { TracedRun } from "../src/standards/runs";

const SESSIONS = read(readFileSync(new URL("../docs/assets/sessions.jsonl", import.meta.url), "utf8"));
const GENERATED = Array.from({ length: 100 }, (_, seed) => print(trace(expression(random(seed), 4, true))));

const written = (process: string, columns?: number) => layout(trace(process), columns).map(plain);
const corpus = (runs: TracedRun[]): Corpus => ({ runs, together: [] });
const PATH = /@"[^"]*"/g;
const stats = (from: Corpus) => table(summarized(from));
const alone = (only: TracedRun): Subject => ({ run: only, others: [] });
const run = (process: string, time: TracedRun["time"] = []): TracedRun => ({ id: "r", process, time });

describe("layout", () => {
  it("writes one turn a line and folds what repeats", () => {
    expect(written("human -> model -> tool.a -> model -> tool.a -> model -> (tool.b || tool.b || tool.c!) -> model")).toEqual([
      "human",
      "-> (model -> tool.a){2}",
      "-> model -> (tool.b[2] || tool.c!)",
      "-> model",
    ]);
  });

  it("opens a nested context on lines of its own", () => {
    expect(written("model -> agent.worker{ model -> tool.a -> model }! -> model")).toEqual([
      "model -> agent.worker{",
      "  model -> tool.a",
      "  -> model",
      "}!",
      "-> model",
    ]);
  });

  it.each([
    "tool.a || tool.a",
    "(tool.a || tool.a) -> (tool.a || tool.a)",
    "(model -> tool.a) || (model -> tool.a) || code",
    "agent{ model } || agent{ model } || agent{ model -> tool! }!",
    "tool.a -> tool.a -> human -> human",
  ])("keeps %s a valid expression of the same trace", (process) => {
    for (const columns of [Infinity, 12]) expect(print(trace(written(process, columns).join("\n")))).toBe(print(trace(process)));
  });

  it("writes every real run as the expression it is, wrapped or not", () => {
    const again = (process: string, columns: number) => print(trace(layout(trace(process), columns).map(plain).join("\n")));
    for (const process of [...SESSIONS.map((each) => each.process), ...GENERATED]) {
      const short = process.replaceAll(PATH, "");
      expect(again(process, Infinity)).toBe(print(trace(process)));
      expect(again(short, 60)).toBe(print(trace(short)));
    }
  });

  it("points each step at its places in the trace", () => {
    const lines = layout(trace("human -> model -> tool.a -> model -> tool.a -> agent{ model }"));
    expect(lines.flat().flatMap(({ text, steps }) => (steps ? [[text, steps]] : []))).toEqual([
      ["human", [0]],
      ["model", [1]],
      ["tool.a", [2]],
      ["model", [3]],
      ["tool.a", [4]],
      ["agent{", [5]],
      ["model", [6]],
    ]);
  });

  it("keeps the file name of a path that does not fit", () => {
    expect(written('model -> tool.edit@"a/very/long/path/to/some/file.ts"', 30)).toEqual(['model -> tool.edit@"…/file.ts"']);
  });

  it("writes every step apart when it is not to fold", () => {
    expect(layout(trace("tool.a -> tool.a"), Infinity, false).map(plain)).toEqual(["tool.a", "-> tool.a"]);
  });

  it("writes a design as it is", () => {
    expect(layout(parse("model* -> ... -> (tool | code)")).map(plain)).toEqual(["model* -> ... -> tool | code"]);
  });
});

describe("lines", () => {
  it("clips, measures and spells durations and counts", () => {
    expect(plain(clipped([span("abc"), span("defg"), span("h")], 5))).toBe("abcd…");
    expect(width([span("abc"), span("de")])).toBe(5);
    expect([0.04, 12.4, 90, 5400, 400_000].map(duration)).toEqual(["0.0s", "12s", "2m", "2h", "5d"]);
    expect([plural(1, "step"), plural(1200, "step")]).toEqual(["1 step", "1,200 steps"]);
  });
});

const RETRIES = PATTERNS.find(({ name }) => name === "repeats what just failed") ?? PATTERNS[0];

describe("patterns", () => {
  it("are policies that real sessions break and a clean run keeps", () => {
    for (const { policy } of PATTERNS) expect(matches(trace("human -> model -> tool.Read -> model"), policy)).toEqual([]);
    expect(SESSIONS.some(({ process }) => matches(trace(process), RETRIES.policy).length)).toBe(true);
  });

  it("finds a query, and the steps that break a policy", () => {
    const process = trace("model -> tool.a! -> model -> tool.a!");
    expect(matches(process, "tool!").map(({ steps }) => steps)).toEqual([[1], [3]]);
    expect(matches(process, "no tool.$x! -> model -> tool.$x!")).toEqual([{ text: "tool.a! -> model -> tool.a!", steps: [1, 2, 3] }]);
    expect(conforms(process, parse("model -> ..."))).toBe(true);
  });
});

describe("screen", () => {
  const long = alone(run(`human -> ${Array.from({ length: 30 }, (_, index) => `model -> tool.t${index}${index % 10 === 3 ? "!" : ""}`).join(" -> ")}`));
  const shown = { project: "app", name: "0123456789", modified: 0, position: 1, total: 2 };
  const view: View = { ...START, form: "grammar", subject: long, shown };
  const size = { columns: 40, rows: 12 };

  it("follows the tail until it is scrolled, and again at the end", () => {
    const tail = draw(view, size, 0);
    expect(tail.above.map(plain)).toEqual(["app · 0123456789 · ● t29 · 1 of 2", "61 steps · 3 failed", ""]);
    expect(plain(tail.body.at(-1) ?? [])).toBe("-> model -> tool.t29");
    const up = scrolled(view, tail.top - 1, tail);
    expect(up.top).toBe(tail.top - 1);
    expect(scrolled(up, tail.top, draw(up, size, 0)).top).toBe("tail");
    expect(scrolled(up, -5, tail).top).toBe(0);
    expect(plain(draw(view, size, 700_000).above[0])).toContain("idle 12m");
  });

  it("marks what a query finds, shows the last match and steps through them", () => {
    const found = searched(view, "tool!");
    const drawn = draw(found, size, 0);
    expect(drawn.search.map(plain)).toEqual(["tool!  3 found"]);
    expect(drawn.body.flat().filter((each) => each.marked)).toMatchObject([{ text: "tool.t23!", tone: "fail" }]);
    const first = following(found, drawn);
    expect(
      plain(
        draw(first, size, 0)
          .body.flat()
          .filter((each) => each.marked),
      ),
    ).toBe("tool.t3!");
    const second = following(first, draw(first, size, 0));
    expect(
      plain(
        draw(second, size, 0)
          .body.flat()
          .filter((each) => each.marked),
      ),
    ).toBe("tool.t13!");
    expect(following(view, draw(view, size, 0))).toBe(view);
    expect(searched(found, null).top).toBe("tail");
  });

  it("says what is wrong with a query", () => {
    expect(draw(searched(view, "modle"), size, 0).search.map(plain)[0]).toMatch(/^modle {2}unknown actor 'modle'/);
  });

  it("lists the patterns of a run and toggles them", () => {
    const failing = { ...view, subject: alone(run("model -> tool.a@x! -> model -> tool.a@x! -> model")) };
    const drawn = draw(failing, size, 0);
    expect(drawn.patterns.map(plain)).toEqual(["1 repeats what just failed ×1"]);
    const on = toggled(failing, 0, drawn);
    expect(on.query).toBe(RETRIES.policy);
    expect(draw(on, size, 0).patterns[0][1].marked).toBe(true);
    expect(toggled(on, 0, draw(on, size, 0)).query).toBeNull();
    expect(toggled(failing, 7, drawn)).toBe(failing);
  });

  it("waits when there is no run, and prints a whole run with its times", () => {
    expect(draw(START, size, 0).body.map(plain)[0]).toBe("Waiting for an agent.");
    const timed = { ...view, subject: alone(run("human -> model -> tool.a!", [null, [0, 2], [2, 65]])) };
    expect(transcript(timed, 40, 0).map(plain)).toEqual([
      "app · 0123456789 · ● a · 1 of 2",
      "3 steps · 1m · 1 failed",
      "",
      "human",
      "-> model -> tool.a!                   1m",
    ]);
    const patterned = { ...view, subject: alone(run("model -> tool.a@x! -> model -> tool.a@x!")) };
    expect(transcript(patterned, 40, 0).map(plain).at(-1)).toBe("1 repeats what just failed ×1");
  });

  it("switches between the graph and the grammar, and marks a search in both", () => {
    const found = searched({ ...START, subject: long, shown }, "tool!");
    const marked = (from: View) =>
      draw(from, size, 0)
        .body.flat()
        .filter((each) => each.marked)
        .map(({ text }) => text);
    expect(marked(found)).toEqual(["t3", ", +29"]);
    expect(marked(switched(found))).toEqual(["tool.t23!"]);
    expect(switched(switched(view))).toEqual(view);
  });

  it("keeps bars readable when one turn took all night", () => {
    const turns = Array.from({ length: 40 }, (_, index) => `model -> tool.t${index}`).join(" -> ");
    const time = Array.from({ length: 80 }, (_, index): [number, number] => [index * 10, index * 10 + (index === 41 ? 90_000 : 10)]);
    const bars = scene(alone(run(turns, time)), 80, null, "grammar").trace.map((line) => plain(line).replaceAll(/[^█]/g, "").length);
    expect(new Set(bars)).toEqual(new Set([8]));
  });

  it("draws a run once for each width and query", () => {
    expect(scene(long, 40, null)).toBe(scene(long, 40, null));
    expect(scene(long, 41, null)).not.toBe(scene(long, 40, null));
  });
});

describe("agents at work at the same time", () => {
  const edits = (id: string, ...at: [file: string, start: number][]): TracedRun => ({
    id,
    process: ["human", "model", ...at.map(([file]) => `tool.Edit@${file}`)].join(" -> "),
    time: [null, [at[0][1] - 5, at[0][1] - 4], ...at.map(([, start]): [number, number] => [start, start + 1])],
  });
  const met = (...runs: TracedRun[]) => together(runs).map(({ trace: { process } }) => process);

  it("become one trace of the files they share", () => {
    const [meeting] = together([edits("a", ["x", 10], ["own", 11], ["x", 30]), edits("b", ["x", 20])]);
    expect(meeting).toEqual({
      runs: ["a", "b"],
      trace: {
        id: "a + b",
        process: "agent.a{ tool.Edit@x } || agent.b{ tool.Edit@x }",
        time: [
          [30, 31],
          [30, 31],
          [20, 21],
          [20, 21],
        ],
      },
    });
  });

  it("do not meet when one is done, waits for a person or works on other files", () => {
    expect(met(edits("a", ["x", 10]), edits("b", ["x", 20]))).toEqual([]);
    expect(met(edits("a", ["x", 10], ["x", 30]), edits("b", ["y", 20]))).toEqual([]);
    const waiting: TracedRun = {
      id: "w",
      process: "tool.Edit@x -> human -> tool.Edit@x",
      time: [
        [1, 2],
        [40, 40],
        [40, 41],
      ],
    };
    expect(met(waiting, edits("b", ["x", 20]))).toEqual([]);
    expect(met(edits("a", ["x", 10]), run("tool.Edit@x", [null]))).toEqual([]);
  });

  it("do not count what a session changes once its sub-agent has returned", () => {
    const times: TracedRun["time"] = [
      [0, 1],
      [1, 9],
      [5, 6],
      [10, 11],
    ];
    expect(met({ id: "s", process: "tool.Edit@x -> agent{ tool.Edit@x } -> tool.Edit@x", time: times })).toEqual([]);
    expect(met({ id: "s", process: "tool.Edit@x -> agent{ tool.Edit@x } -> tool.Edit@x", time: [times[0], [1, 1], [5, 12], times[3]] })).toHaveLength(1);
  });

  it("include sub-agents, also those a session does not wait for", () => {
    const background: TracedRun = {
      id: "s",
      process: "model -> agent.fix{ tool.Edit@x } -> model -> tool.Write@x",
      time: [
        [0, 1],
        [1, 1],
        [5, 9],
        [2, 3],
        [6, 7],
      ],
    };
    expect(met(background)).toEqual(["agent.fix{ tool.Edit@x } || agent.s{ tool.Write@x }"]);
    const subject = { run: background, others: [] };
    const drawn = draw({ ...START, subject, shown: { project: "", name: "", modified: 0, position: 1, total: 1 } }, { columns: 60, rows: 20 }, 0);
    expect(drawn.patterns.map(plain)).toContain("1 two agents change one file at once ×1");
    const on = draw(toggled({ ...START, subject }, 0, drawn), { columns: 60, rows: 20 }, 0);
    expect(on.body.map(plain).map((line) => line.replace(/ +\d\d:\d\d$/, " at"))).toEqual([
      "agent.fix{",
      "  tool.Edit@x at",
      "} || agent.s{",
      "  tool.Write@x at",
      "}",
    ]);
    expect(on.body.flat().filter((each) => each.marked)).toHaveLength(2);
  });
});

describe("what an agent is doing", () => {
  const state = (process: string, idle: number) =>
    plain(
      draw(
        { ...START, subject: alone(run(process)), shown: { project: "p", name: "n", modified: 0, position: 1, total: 1 } },
        { columns: 80, rows: 9 },
        idle * 1000,
      ).above[0],
    );

  it("says whose turn it is", () => {
    expect(state("human -> model -> tool.Bash", 40)).toBe("p · n · ● Bash 40s");
    expect(state("human -> model -> (tool.Bash || tool.Read)", 40)).toBe("p · n · ● working 40s");
    expect(state("human", 40)).toBe("p · n · ● thinking 40s");
    expect(state("human -> model", 40)).toBe("p · n · ● your turn 40s");
    expect(state("human -> model", 700)).toBe("p · n · idle 12m");
  });
});

describe("stats", () => {
  it("counts real sessions", () => {
    const lines = stats(corpus(SESSIONS)).map(plain);
    expect(lines[0]).toMatch(/^\d+ runs · [\d,]+ steps · \d+ failed · \d+ recovered · [\d-]+ to [\d-]+$/);
    expect(lines).toContainEqual(expect.stringMatching(/^model +█+ +[\d,]+/));
    for (const { name } of PATTERNS) expect(lines.some((line) => line.slice(2).startsWith(name))).toBe(true);
  });

  it("counts runs without times, over one day or two, or no runs at all", () => {
    expect(
      plain(
        stats(
          corpus([
            run("model -> tool", [
              [1.7e9, 1.7e9 + 1],
              [1.8e9, 1.8e9 + 1],
            ]),
          ]),
        )[0],
      ),
    ).toMatch(/\d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2}$/);
    expect(plain(stats(corpus([run("model -> tool.a")]))[0])).toBe("1 run · 2 steps");
    expect(plain(stats(corpus([run("model", [[1.7e9, 1.7e9 + 1]])]))[0])).toMatch(/1 step · \d{4}-\d{2}-\d{2}$/);
    expect(plain(stats(corpus([]))[0])).toBe("0 runs · 0 steps");
    const many = run(Array.from({ length: 20 }, (_, index) => `tool.t${index}`).join(" -> "));
    expect(stats(corpus([many])).map(plain)).toContain("and 8 more");
    const failing = Array.from({ length: 4 }, (_, index) => ({ ...run("tool.a@x! -> model -> tool.a@x!"), id: `r${index}` }));
    const findings = stats(corpus(failing)).map(plain);
    const at = findings.indexOf("✗ repeats what just failed · 4 of 4 runs (100.0%)");
    expect(findings.slice(at + 2, at + 7)).toEqual([
      "  no tool.$x@$f! -> model -> tool.$x@$f!",
      ...["r1", "r2", "r3"].map((id) => `    ${id}  tool.a@x! -> model -> tool.a@x!`),
      "    and 1 more",
    ]);
  });
});
