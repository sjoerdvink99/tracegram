import type { Actor } from "../grammar/ast";

export type Tone = Actor | "look" | "change" | "run" | "plain" | "strong" | "muted" | "fail" | "good";
export type Span = { text: string; tone: Tone; steps?: number[]; marked?: boolean };
export type Line = Span[];

export const span = (text: string, tone: Tone = "plain"): Span => ({ text, tone });

export const width = (line: Line): number => line.reduce((total, { text }) => total + text.length, 0);

export const plain = (line: Line): string =>
  line
    .map(({ text }) => text)
    .join("")
    .trimEnd();

export function joined(line: Line): Line {
  const found: Span[] = [];
  for (const { text, tone, marked } of line) {
    const last = found.at(-1);
    if (last?.tone === tone && Boolean(last.marked) === Boolean(marked)) last.text += text;
    else found.push({ text, tone, ...(marked ? { marked } : {}) });
  }
  return found;
}

export function clipped(line: Line, columns: number): Line {
  let room = columns;
  return line.flatMap((each) => {
    if (room <= 0) return [];
    const text = each.text.length > room ? `${each.text.slice(0, room - 1)}…` : each.text;
    room -= each.text.length;
    return [{ ...each, text }];
  });
}

const EIGHTHS = " ▏▎▍▌▋▊▉█";
const HEIGHTS = " ▁▂▃▄▅▆▇█";
const FULL = 8;

const eighths = (share: number, cells: number): number => (share > 0 ? Math.max(1, Math.round(share * cells * FULL)) : 0);

export function bar(share: number, columns: number): string {
  const filled = eighths(share, columns);
  return `${EIGHTHS[FULL].repeat(Math.floor(filled / FULL))}${EIGHTHS[filled % FULL].trim()}`.padEnd(columns);
}

export const height = (share: number): string => HEIGHTS[eighths(share, 1)];

export const padded = (text: string, columns: number): string => (text.length > columns ? `${text.slice(0, columns - 1)}…` : text.padEnd(columns));

const UUID = /^([0-9a-f]{8})-[0-9a-f-]{27}$/;

export const short = (id: string): string => UUID.exec(id)?.[1] ?? id;

export const dayOf = (seconds: number): string => new Date(seconds * 1000).toLocaleDateString("en-CA");

export const timeOf = (seconds: number): string => new Date(seconds * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export const moment = (seconds: number): string => `${dayOf(seconds)} ${timeOf(seconds)}`;

export function duration(seconds: number): string {
  if (seconds < 10) return `${seconds.toFixed(1)}s`;
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

export const plural = (count: number, one: string, many = `${one}s`): string => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
