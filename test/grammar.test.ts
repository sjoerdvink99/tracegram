import { describe, expect, it } from "vitest";
import fixtures from "../grammar/fixtures.json";
import { steps } from "../src/grammar/ast";
import { check } from "../src/grammar/check";
import { fold } from "../src/grammar/fold";
import { find } from "../src/grammar/match";
import { ParseError, parse, parsePolicy } from "../src/grammar/parse";
import { print, printClause } from "../src/grammar/print";
import { TraceError, trace } from "../src/grammar/trace";
import { conforms } from "./generate";

describe("grammar fixtures", () => {
  it.each(fixtures.roundtrip)("prints %s canonically", (text) => {
    expect(print(parse(text))).toBe(text);
  });

  it.each(fixtures.canonical)("canonicalizes %s", (text, expected) => {
    expect(print(parse(text))).toBe(expected);
  });

  it.each(fixtures.errors as [string, number, string][])("rejects %s at %i: %s", (text, position, reason) => {
    expect(() => parse(text)).toThrow(ParseError);
    expect(() => parse(text)).toThrow(expect.objectContaining({ position, reason }));
  });

  it.each(fixtures.traces as [string, number | null][])("grounds %s", (text, count) => {
    if (count === null) expect(() => trace(text)).toThrow(TraceError);
    else expect(steps(trace(text))).toHaveLength(count);
  });

  it.each(fixtures.conforms)("%s ⊨ %s is %s", (run, spec, expected) => {
    expect(conforms(run as string, parse(spec as string))).toBe(expected);
  });

  it.each(fixtures.find)("finds %s in %s", (run, query, expected) => {
    expect(find(run as string, query as string).map((hit) => hit.text)).toEqual(expected);
  });

  it.each(fixtures.positions)("finds %s at the positions of %s", (run, query, expected) => {
    expect(find(run as string, query as string).map((hit) => hit.steps)).toEqual(expected);
  });

  it.each(fixtures.fold)("folds %s", (run, expected) => {
    expect(print(fold(trace(run)))).toBe(expected);
  });

  it.each(fixtures.policies)("prints the policy %s canonically", (text) => {
    expect(parsePolicy(text).map(printClause).join(" & ")).toBe(text);
  });

  it.each(fixtures.policyErrors as [string, number, string][])("rejects the policy %s at %i: %s", (text, position, reason) => {
    expect(() => parsePolicy(text)).toThrow(ParseError);
    expect(() => parsePolicy(text)).toThrow(expect.objectContaining({ position, reason }));
  });

  it.each(fixtures.check)("checks %s against %s", (run, policy, expected) => {
    expect(check(run as string, policy as string).map((violation) => [violation.clause, violation.steps])).toEqual(expected);
  });

  it.each(fixtures.partial)("checks the prefix %s against %s", (run, policy, expected) => {
    expect(check(run as string, policy as string, { partial: true }).map((violation) => [violation.clause, violation.steps])).toEqual(expected);
  });

  it("prints each node of a list on its own, whatever its position", () => {
    const nodes = Array.from({ length: 8 }, () => trace("tool.read"));
    expect(nodes.map(print)).toEqual(Array(8).fill("tool.read"));
  });
});
