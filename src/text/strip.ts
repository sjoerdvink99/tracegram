import type { Actor, Step } from "../grammar/ast";
import { span, type Line, type Span, type Tone } from "./line";

type Look = { cell: string; tone: Tone };

const FAILED: Look = { cell: "✗", tone: "fail" };
const LOOKS: [Actor, Look][] = [
  ["human", { cell: "┃", tone: "human" }],
  ["agent", { cell: "█", tone: "agent" }],
  ["code", { cell: "▃", tone: "code" }],
  ["tool", { cell: "▅", tone: "tool" }],
  ["model", { cell: "▁", tone: "model" }],
];

export const LEGEND: Line = [...LOOKS, ["failed", FAILED] as const].flatMap(([name, { cell, tone }]) => [span(`${cell} `, tone), span(`${name}   `, "muted")]);

function look(steps: Step[]): Look {
  if (steps.some((step) => step.failed)) return FAILED;
  return LOOKS.find(([actor]) => steps.some((step) => step.actor === actor))?.[1] ?? FAILED;
}

export function strip(steps: Step[], columns: number, hits: ReadonlySet<number> = new Set()): Line {
  const cells = Math.min(steps.length, columns);
  const from = (cell: number) => Math.floor((cell * steps.length) / cells);
  const line: Span[] = [];
  for (let index = 0; index < cells; index += 1) {
    const [start, end] = [from(index), from(index + 1)];
    const { cell, tone } = look(steps.slice(start, end));
    const marked = Array.from({ length: end - start }, (_, offset) => start + offset).some((step) => hits.has(step));
    const last = line.at(-1);
    if (last?.tone === tone && Boolean(last.marked) === marked) last.text += cell;
    else line.push({ ...span(cell, tone), ...(marked ? { marked } : {}) });
  }
  return line;
}
