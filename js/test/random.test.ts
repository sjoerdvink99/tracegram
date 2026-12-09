import { describe, expect, it } from "vitest";
import { LEVELS, LOOPS, abstract, check, conforms, find, parse, print, render, steps, trace } from "../src";
import { expression, random } from "./generate";

const SEEDS = Array.from({ length: 60 }, (_, index) => index + 1);
const POLICIES = Array.from({ length: 200 }, (_, index) => index + 1);
const PATTERNS = ["tool", "tool!", "model", "agent", "human", "tool.read", "~model", "_", "tool@a", "tool.$x", "tool@$f"];
const ORDERED = ["after", "before", "with"];
const finite = (svg: string) => !/NaN|undefined|Infinity/.test(svg);

describe("randomized", () => {
  it.each(SEEDS)("prints and parses expression %i to a fixed point", (seed) => {
    const text = print(expression(random(seed), 4, false));
    expect(print(parse(text))).toBe(text);
  });

  it.each(SEEDS)("accepts the trace of ground expression %i", (seed) => {
    const text = print(expression(random(seed), 4, true));
    expect(conforms(trace(text), text)).toBe(true);
  });

  it.each(SEEDS)("abstracts trace %i soundly and idempotently", (seed) => {
    const run = trace(print(expression(random(seed), 4, true)));
    for (const level of LEVELS) {
      for (const loops of LOOPS) {
        const abstracted = abstract(run, level, loops);
        expect(conforms(run, abstracted)).toBe(true);
        expect(print(abstract(abstracted, level, loops))).toBe(print(abstracted));
      }
    }
  });

  it.each(POLICIES)("checks run %i against a design exactly when it conforms", (seed) => {
    const next = random(seed);
    const run = trace(print(expression(next, 3, true)));
    const design = expression(next, 3, false);
    expect(check(run, print(design)).length === 0).toBe(conforms(run, design));
  });

  it.each(POLICIES)("checks run %i against an absent pattern exactly when nothing is found", (seed) => {
    const next = random(seed);
    const run = trace(print(expression(next, 3, true)));
    const pattern = print(expression(next, 2, false));
    expect(check(run, `no ${pattern}`).length === 0).toBe(find(run, pattern).length === 0);
  });

  it.each(POLICIES)("keeps every violation of prefix %i in each run that continues it", (seed) => {
    const next = random(seed);
    const pick = <T>(items: readonly T[]) => items[Math.floor(next() * items.length)];
    const prefix = print(expression(next, 3, true));
    const rule = `${pick(["every", "no"])} ${pick(PATTERNS)} ${pick(ORDERED)} ${pick(PATTERNS)}`;
    const policy = `(${print(expression(next, 3, false))}) | ... & ${rule} & no ${print(expression(next, 2, false))}`;
    const reported = check(prefix, policy, { partial: true });
    for (let extension = 0; extension < 3; extension += 1) {
      const run = `(${prefix}) -> (${print(expression(next, 2, true))})`;
      const kept = new Set(check(run, policy).map((violation) => violation.clause));
      reported.forEach((violation) => expect(kept.has(violation.clause)).toBe(true));
    }
  });

  it.each(POLICIES)("binds the variables of pattern %i as substituting every value would", (seed) => {
    const next = random(seed);
    const run = trace(print(expression(next, 3, true)));
    const pattern = print(expression(next, 3, false))
      .replace(/\.read/g, ".$x")
      .replace(/@a/g, "@$f");
    const substituted = ["read", "write", "search", "plan", "zz"].flatMap((name) =>
      ["a", "b", "zz"].map((resource) => pattern.replace(/\$x/g, name).replace(/\$f/g, resource)),
    );
    expect(conforms(run, pattern)).toBe(substituted.some((each) => conforms(run, each)));
    expect(check(run, `no ${pattern}`).length === 0).toBe(substituted.every((each) => find(run, each).length === 0));
  });

  it.each(SEEDS)("renders a diagram of expression %i", async (seed) => {
    expect(finite(await render({ mark: "diagram", process: print(expression(random(seed), 4, false)) }))).toBe(true);
  });

  it.each(SEEDS.slice(0, 20))("renders every corpus mark for corpus %i", async (seed) => {
    const next = random(seed);
    const runs = Array.from({ length: 25 }, () => print(expression(next, 3, true)));
    const plain = { data: { values: runs } };
    const grouped = { data: { values: runs.map((process, index) => ({ process, side: index < 12 ? "a" : "b" })) }, trace: { group: "side" } };
    for (const level of LEVELS) {
      for (const source of [plain, grouped]) {
        expect(finite(await render({ mark: "icicle", ...source, level, highlight: "tool" }))).toBe(true);
        expect(finite(await render({ mark: "variants", ...source, level, highlight: "model -> tool", limit: 5 }))).toBe(true);
        expect(finite(await render({ mark: "transitions", ...source, level, limit: 6 }))).toBe(true);
        expect(finite(await render({ mark: "graph", ...source, level, limit: 6 }))).toBe(true);
        expect(finite(await render({ mark: "sankey", ...source, level, limit: 5, height: 160 }))).toBe(true);
        expect(finite(await render({ mark: "activities", ...source, level, limit: 6 }))).toBe(true);
        expect(finite(await render({ mark: "sequences", ...source, highlight: "tool", limit: 8 }))).toBe(true);
        expect(finite(await render({ mark: "projection", ...source, level, highlight: "tool" }))).toBe(true);
      }
      expect(finite(await render({ mark: "distribution", ...grouped, highlight: "tool" }))).toBe(true);
      expect(finite(await render({ mark: "distribution", ...plain, measure: "failures" }))).toBe(true);
    }
  });

  it.each(SEEDS.slice(0, 20))("renders a timeline for trace %i", async (seed) => {
    const next = random(seed);
    const process = print(expression(next, 3, true));
    let clock = 0;
    const time = steps(trace(process)).map(() => {
      const start = clock;
      clock += next();
      return next() < 0.1 ? null : ([start, clock] as [number, number]);
    });
    const data = { values: [{ process, time }] };
    expect(finite(await render({ mark: "timeline", data }))).toBe(true);
    expect(finite(await render({ mark: "timeline", data, lanes: "agent" }))).toBe(true);
    expect(finite(await render({ mark: "handoffs", data }))).toBe(true);
    expect(finite(await render({ mark: "durations", data: { values: [...data.values, ...data.values] }, level: "actors" }))).toBe(true);
    expect(finite(await render({ mark: "distribution", data, measure: "duration" }))).toBe(true);
  });
});
