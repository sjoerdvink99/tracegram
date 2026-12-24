import type { Line, Span, Tone } from "../text/line";

const ESCAPE = "\u001b[";
const RESET = `${ESCAPE}0m`;
const INVERSE = "7";
const CODES: Record<Tone, string> = {
  plain: "",
  strong: "1",
  muted: "2",
  fail: "31",
  good: "32",
  model: "35",
  tool: "36",
  look: "36",
  change: "35",
  run: "34",
  agent: "33",
  human: "34",
  code: "37",
  _: "37",
};

export const SCREEN = {
  enter: `${ESCAPE}?1049h${ESCAPE}?25l`,
  leave: `${ESCAPE}?25h${ESCAPE}?1049l`,
  home: `${ESCAPE}H`,
  clearLine: `${ESCAPE}K`,
  clearBelow: `${ESCAPE}J`,
};

export const isColored = (stream: { isTTY?: boolean }): boolean => Boolean(stream.isTTY) && !process.env.NO_COLOR;

function painted({ text, tone, marked }: Span): string {
  const code = [CODES[tone], marked ? INVERSE : ""].filter(Boolean).join(";");
  return code ? `${ESCAPE}${code}m${text}${RESET}` : text;
}

export const paint = (line: Line, colored: boolean): string =>
  line
    .map((each) => (colored ? painted(each) : each.text))
    .join("")
    .trimEnd();

export function print(lines: Line[]): void {
  for (const line of lines) console.log(paint(line, isColored(process.stdout)));
}
