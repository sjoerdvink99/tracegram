import type { Line, Span, Tone } from "../src/text/line";
import { width } from "../src/text/line";

const [CELL, ROW, SIZE, MARGIN] = [8.4, 20, 14, 24];
const BACKGROUND = "#0d1117";
const COLORS: Record<Tone, string> = {
  plain: "#e6edf3",
  strong: "#ffffff",
  muted: "#7d8590",
  fail: "#ff7b72",
  good: "#56d364",
  model: "#d2a8ff",
  tool: "#56d4dd",
  look: "#56d4dd",
  change: "#d2a8ff",
  run: "#79c0ff",
  agent: "#e3b341",
  human: "#79c0ff",
  code: "#c9d1d9",
  _: "#c9d1d9",
};
const HEIGHTS = " ▁▂▃▄▅▆▇█";
const WIDTHS = " ▏▎▍▌▋▊▉█";
const EIGHTH = 1 / 8;
const LIGHT = "░";
const WORD = /[▁-█▉-▏░]|[^▁-█▉-▏░]+/gu;

const escaped = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const rounded = (value: number): number => Number(value.toFixed(2));

function rectangle(x: number, y: number, wide: number, high: number, color: string, opacity = 1): string {
  const [left, top, across, down] = [x, y, wide, high].map(rounded);
  return `<rect x="${left}" y="${top}" width="${across}" height="${down}" fill="${color}"${opacity < 1 ? ` opacity="${opacity}"` : ""}/>`;
}

function piece(text: string, x: number, y: number, { tone, marked }: Span): string {
  const color = COLORS[tone];
  if (text === LIGHT) return rectangle(x, y + 4, CELL, ROW - 8, color, 0.45);
  const wide = WIDTHS.indexOf(text) * EIGHTH;
  if (text.length === 1 && wide > 0) return rectangle(x, y + 4, CELL * wide, ROW - 8, color);
  const high = HEIGHTS.indexOf(text) * EIGHTH * (ROW - 4);
  if (text.length === 1 && high > 0) return rectangle(x, y + ROW - 2 - high, CELL - 1, high, color);
  if (!text.trim()) return "";
  const back = marked ? rectangle(x, y + 1, text.length * CELL, ROW - 2, color) : "";
  const weight = tone === "strong" ? ' font-weight="600"' : "";
  return `${back}<text x="${rounded(x)}" y="${y + 15}" fill="${marked ? BACKGROUND : color}"${weight} textLength="${rounded(text.length * CELL)}" xml:space="preserve">${escaped(text)}</text>`;
}

function drawn(line: Line, y: number): string {
  let column = 0;
  return line
    .flatMap((each) =>
      (each.text.match(WORD) ?? []).map((text) => {
        const found = piece(text, MARGIN + column * CELL, y, each);
        column += text.length;
        return found;
      }),
    )
    .join("");
}

export function picture(lines: Line[]): string {
  const [wide, high] = [Math.ceil(2 * MARGIN + CELL * Math.max(...lines.map(width))), 2 * MARGIN + ROW * lines.length];
  const rows = lines.map((line, index) => drawn(line, MARGIN + index * ROW)).filter(Boolean);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} ${high}" width="${wide}" height="${high}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="${SIZE}">`,
    `<rect width="${wide}" height="${high}" rx="10" fill="${BACKGROUND}"/>`,
    ...rows,
    "</svg>\n",
  ].join("\n");
}
