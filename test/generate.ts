import { ACTORS, choice, parallel, repeat, sequence, step, type Node } from "../src/grammar/ast";
import { check } from "../src/grammar/check";

export const conforms = (run: string | Node, design: Node) => !check(run, [{ t: "design", process: design }]).length;

export function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = [null, "read", "write", "search", "plan"];
const RESOURCES = [null, null, "a", "b"];

export function expression(next: () => number, depth: number, ground: boolean): Node {
  const pick = <T>(items: readonly T[]) => items[Math.floor(next() * items.length)];
  const roll = next();
  if (!ground && roll < 0.05) return { t: "gap" };
  if (depth <= 0 || roll < 0.35) {
    const actor = pick(ACTORS);
    const body = actor === "agent" && depth > 0 && next() < 0.5 ? expression(next, depth - 1, ground) : null;
    return step(actor, { name: pick(NAMES), resource: pick(RESOURCES), body, failed: next() < 0.1, negated: !ground && next() < 0.1 });
  }
  const children = () => Array.from({ length: 2 + Math.floor(next() * 2) }, () => expression(next, depth - 1, ground));
  if (roll < 0.6) return sequence(children());
  if (roll < 0.75) return parallel(children());
  if (roll < 0.85 && !ground) return choice(children());
  const inner = expression(next, depth - 1, ground);
  const isParallel = next() < 0.5;
  if (ground) return repeat(inner, 2, 2, isParallel);
  const lo = pick([0, 1, 2]);
  return repeat(inner, lo, pick([null, lo, lo + 1]), isParallel);
}
