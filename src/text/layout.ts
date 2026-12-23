import { placed, stepCount, type Node, type Step } from "../grammar/ast";
import { label, print } from "../grammar/print";
import { span, width, type Line, type Tone } from "./line";

type Group = { items: Node[]; count: number; at: number[] };

const INDENT = 2;
const HANG = 3;
const OPENS_TURN = new Set(["model", "human"]);

export function layout(run: Node, columns = Infinity, isFolding = true): Line[] {
  const lines: Line[] = [[]];

  const open = (indent: number) => void lines.push(indent ? [span(" ".repeat(indent))] : []);

  const put = (indent: number, text: string, tone: Tone = "muted", steps?: number[]) => {
    const line = lines[lines.length - 1];
    if (width(line) > indent + HANG && width(line) + text.trimEnd().length > columns) open(indent + HANG);
    lines[lines.length - 1].push({ text, tone, ...(steps ? { steps } : {}) });
  };

  const folded = (units: Node[][], at: number[]) => grouped(units, at, isFolding);

  const process = (node: Node, at: number[], indent: number) => {
    if (node.t === "par") return parallel(folded(node.items.map(alone), at), indent);
    folded(turns(node.t === "seq" ? node.items : [node]), at).forEach((turn, index) => {
      if (index) {
        open(indent);
        put(indent, "-> ");
      }
      repeated(turn, "{}", indent);
    });
  };

  const parallel = (branches: Group[], indent: number) =>
    branches.forEach((branch, index) => {
      if (index) put(indent, " || ");
      repeated(branch, "[]", indent);
    });

  const repeated = ({ items, count, at }: Group, [before, after]: string, indent: number) => {
    const isGrouped = count > 1 && (items.length > 1 || (items[0].t === "par" && folded(items[0].items.map(alone), at).length === 1));
    if (isGrouped) put(indent, "(");
    chain(items, at, indent);
    if (isGrouped) put(indent, ")");
    if (count > 1) put(indent, `${before}${count}${after}`);
  };

  const chain = (items: Node[], at: number[], indent: number) =>
    placed(items, 0).forEach(([item, offset], index) => {
      if (index) put(indent, " -> ");
      term(item, shifted(at, offset), indent);
    });

  const term = (node: Node, at: number[], indent: number) => {
    if (node.t === "step") return step(node, at, indent);
    if (node.t !== "par" && node.t !== "seq") return put(indent, print(node));
    const branches = node.t === "par" ? folded(node.items.map(alone), at) : [];
    const isGrouped = branches.length !== 1;
    if (isGrouped) put(indent, "(");
    if (node.t === "seq") chain(node.items, at, indent);
    parallel(branches, indent);
    if (isGrouped) put(indent, ")");
  };

  const step = (node: Step, at: number[], indent: number) => {
    const tone = node.failed ? "fail" : node.actor;
    const shown = label(node).length > columns - indent - HANG ? shortened(node) : node;
    if (!node.body) return put(indent, label(shown), tone, at);
    put(indent, `${label({ ...shown, failed: false })}{`, tone, at);
    open(indent + INDENT);
    process(node.body, shifted(at, 1), indent + INDENT);
    open(indent);
    put(indent, node.failed ? "}!" : "}", tone);
  };

  process(run, [0], 0);
  return lines;
}

const alone = (node: Node): Node[] => [node];

export const shortened = (node: Step): Step => ({ ...node, resource: node.resource && node.resource.replace(/^.*\/(?=[^/])/, "…/") });

const shifted = (at: number[], by: number): number[] => at.map((position) => position + by);

const opensTurn = (item: Node): boolean => item.t === "step" && OPENS_TURN.has(item.actor);

function turns(items: Node[]): Node[][] {
  if (items.every((item) => item.t === "step" && !OPENS_TURN.has(item.actor))) return items.map(alone);
  const found: Node[][] = [];
  for (const item of items) {
    if (!found.length || opensTurn(item)) found.push([item]);
    else found[found.length - 1].push(item);
  }
  return found;
}

function grouped(units: Node[][], at: number[], isFolding: boolean): Group[] {
  const found: (Group & { key: string })[] = [];
  let offset = 0;
  for (const items of units) {
    const key = items.map(print).join(" -> ");
    const last = found[found.length - 1];
    if (isFolding && last?.key === key) {
      last.count += 1;
      last.at.push(...shifted(at, offset));
    } else found.push({ key, items, count: 1, at: shifted(at, offset) });
    offset += items.reduce((total, item) => total + stepCount(item), 0);
  }
  return found;
}
