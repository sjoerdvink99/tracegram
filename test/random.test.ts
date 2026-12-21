import { describe, expect, it } from "vitest";
import { check } from "../src/grammar/check";
import { fold } from "../src/grammar/fold";
import { find } from "../src/grammar/match";
import { parse } from "../src/grammar/parse";
import { print } from "../src/grammar/print";
import { trace } from "../src/grammar/trace";
import { conforms, expression, random } from "./generate";

const SEEDS = Array.from({ length: 60 }, (_, index) => index + 1);
const POLICIES = Array.from({ length: 200 }, (_, index) => index + 1);
const PATTERNS = ["tool", "tool!", "model", "agent", "human", "tool.read", "~model", "_", "tool@a", "tool.$x", "tool@$f"];
const ORDERED = ["after", "before", "with"];

describe("randomized", () => {
  it.each(SEEDS)("prints and parses expression %i to a fixed point", (seed) => {
    const text = print(expression(random(seed), 4, false));
    expect(print(parse(text))).toBe(text);
  });

  it.each(SEEDS)("accepts the trace of ground expression %i", (seed) => {
    const text = print(expression(random(seed), 4, true));
    expect(conforms(trace(text), parse(text))).toBe(true);
  });

  it.each(SEEDS)("folds trace %i without changing what it says", (seed) => {
    const run = trace(print(expression(random(seed), 4, true)));
    expect(print(trace(fold(run)))).toBe(print(run));
    expect(print(fold(fold(run)))).toBe(print(fold(run)));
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
    expect(conforms(run, parse(pattern))).toBe(substituted.some((each) => conforms(run, parse(each))));
    expect(check(run, `no ${pattern}`).length === 0).toBe(substituted.every((each) => find(run, each).length === 0));
  });
});
