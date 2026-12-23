import { COMMANDS } from "./conventions";
import { isObject, type Record_ } from "./records";

const [SHELLS, SETUP, WRAPPERS, PROGRAMS] = [COMMANDS.shells, COMMANDS.setup, COMMANDS.wrappers, COMMANDS.programs].map((names) => new Set(names));

const QUOTED = /"[^"]*"|'[^']*'/g;
const SEPARATOR = /&&|\|\||[;\n|]/;
const ASSIGNMENT = /^\w+=/;
const OPTION = /^[-\d]/;
const HARMLESS = /^(-m|-q|-y|--yes)$/;
const PROGRAM = /^[A-Za-z][\w.+-]*$/;
const SUBCOMMAND = /^[A-Za-z][\w:-]*$/;
const RUNS = "run";

export const isShell = (tool: string | null): boolean => tool !== null && SHELLS.has(tool.toLowerCase());

export function commandOf(input: unknown): string | null {
  const text = isObject(input) ? written(input) : null;
  if (!text) return null;
  const found = text
    .replace(QUOTED, '""')
    .split(SEPARATOR)
    .flatMap((part) => invoked(part) ?? []);
  return found.find((command) => !SETUP.has(command.toLowerCase())) ?? found[0] ?? null;
}

function written(input: Record_): string | null {
  const command = COMMANDS.fields.map((field) => input[field]).find((value) => typeof value === "string" || Array.isArray(value));
  if (!Array.isArray(command)) return (command as string | undefined) ?? null;
  const isWrapped = SHELLS.has(nameOf(String(command[0]))) && String(command[1]).startsWith("-");
  return isWrapped ? String(command[command.length - 1]) : command.join(" ");
}

const nameOf = (path: string): string => path.split("/").at(-1) ?? path;

const after = (words: string[], skipped: RegExp): string[] => {
  const start = words.findIndex((word) => !skipped.test(word));
  return start < 0 ? [] : words.slice(start);
};

function invoked(part: string): string | null {
  let words = after(part.replace(/^[\s({]+|[\s)}]+$/g, "").split(/\s+/), ASSIGNMENT);
  while (WRAPPERS.has(words[0])) words = after(after(words.slice(1), OPTION), ASSIGNMENT);
  const [path = "", ...rest] = words;
  const program = nameOf(path);
  if (!PROGRAM.test(program)) return null;
  if (!PROGRAMS.has(program)) return program;
  const [subcommand = "", script = ""] = after(rest, HARMLESS);
  if (!SUBCOMMAND.test(subcommand)) return program;
  return [program, subcommand, ...(subcommand === RUNS && SUBCOMMAND.test(script) ? [script] : [])].join(" ");
}
