import { existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { checkMapping, type Mapping } from "../standards/channels";

const FLAGS = {
  trace: { type: "string" },
  policy: { type: "string" },
  since: { type: "string" },
  "no-resources": { type: "boolean" },
  json: { type: "boolean" },
  together: { type: "boolean" },
  grammar: { type: "boolean" },
  count: { type: "boolean" },
  deny: { type: "boolean" },
  install: { type: "boolean" },
  version: { type: "boolean", short: "v" },
  help: { type: "boolean", short: "h" },
} as const;

export function parsed(args: string[]) {
  const { values, positionals } = parseArgs({ args, options: FLAGS, allowPositionals: true });
  return { ...values, positionals };
}

export type Options = Omit<ReturnType<typeof parsed>, "positionals"> & { sources: string[] };

const textOf = (value: string): string => (existsSync(value) ? readFileSync(value, "utf8") : value);

export const mappingOf = ({ trace }: Options): Mapping | undefined => (trace === undefined ? undefined : checkMapping(JSON.parse(textOf(trace))));

export const policyOf = ({ policy }: Options): string | undefined => (policy === undefined ? undefined : textOf(policy).trim());
