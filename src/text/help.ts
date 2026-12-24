import { span, type Line, type Tone } from "./line";

export const EXAMPLES: [query: string, meaning: string][] = [
  ["tool!", "a tool call that failed"],
  ['tool.Bash@"npm test"!', "a command that failed"],
  ["tool.$x@$f! -> ... -> tool.$x@$f~!", "a failure the agent recovered from"],
  ['tool@"README.md"', "every step that touched a file"],
  ["tool.Edit@$f -> ... -> tool.Edit@$f", "a file edited more than once"],
  ["agent{ ... -> tool! -> ... }", "a sub-agent with a failed call"],
  ["human -> model -> human", "an answer without any tool"],
  ["no tool.Write after tool.WebFetch", "a rule: where it is broken"],
  ["every tool.Edit before tool.Bash", "an edit nothing ran after"],
];

const WIDTH = Math.max(...EXAMPLES.map(([query]) => query.length)) + 2;

const SYMBOLS = [
  [
    ["->", "then"],
    ["||", "at the same time"],
    ["!", "failed"],
    ["~!", "did not fail"],
  ],
  [
    ["@", "file or command"],
    ["_", "any step"],
    ["...", "anything"],
    ["$x", "the same name"],
  ],
];

const SIGNS: [sign: string, tone: Tone, meaning: string][] = [
  ["❯ 2", "human", "second prompt"],
  ["├─", "agent", "a sub-agent"],
  ["✗2", "fail", "failed twice"],
  ["✓", "good", "then worked"],
  ["+3", "strong", "3 more"],
];

export const HELP: Line[] = [
  [span("A row is one round of work: looked, changed, ran", "strong")],
  SIGNS.flatMap(([sign, tone, meaning]) => [span(sign, tone), span(` ${meaning}   `, "muted")]),
  [],
  [span("Search with the grammar", "strong")],
  ...EXAMPLES.map(([query, meaning]): Line => [span(query.padEnd(WIDTH), "tool"), span(meaning, "muted")]),
  [],
  ...SYMBOLS.map((symbols) => symbols.flatMap(([symbol, meaning]) => [span(symbol, "strong"), span(` ${meaning}   `, "muted")])),
];
