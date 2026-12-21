import { span, type Line } from "./line";

export const EXAMPLES: [query: string, meaning: string][] = [
  ["tool!", "a tool call that failed"],
  ["tool.$x! -> model -> tool.$x!", "the same tool failing again"],
  ['tool@"README.md"', "every step that touched a file"],
  ["tool.Edit@$f -> ... -> tool.Edit@$f", "a file edited more than once"],
  ["agent{ ... -> tool! -> ... }", "a sub-agent with a failed call"],
  ["human -> model -> human", "an answer without any tool"],
  ["no tool.Write after tool.WebFetch", "a rule: where it is broken"],
  ["every tool.Edit before tool.Bash", "an edit nothing ran after"],
];

const WIDTH = Math.max(...EXAMPLES.map(([query]) => query.length)) + 2;

export const HELP: Line[] = [
  [span("Search with what you see", "strong")],
  ...EXAMPLES.map(([query, meaning]): Line => [span(query.padEnd(WIDTH), "tool"), span(meaning, "muted")]),
  [],
  [
    span("->", "strong"),
    span(" then   ", "muted"),
    span("||", "strong"),
    span(" at the same time   ", "muted"),
    span("!", "strong"),
    span(" failed   ", "muted"),
    span("@", "strong"),
    span(" file   ", "muted"),
  ],
  [
    span("_", "strong"),
    span(" any step   ", "muted"),
    span("...", "strong"),
    span(" anything   ", "muted"),
    span("$x", "strong"),
    span(" the same name throughout", "muted"),
  ],
];
