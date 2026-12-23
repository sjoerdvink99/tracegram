import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isObject, list, mapping, objects, text, type Record_ } from "../standards/records";
import type { Options } from "./options";

const COMMAND = "npx -y agentwatch guard";
const CHANGES = "Edit|Write";
const EVERYTHING = "*";

const quoted = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`;

const isGuard = (entry: unknown): boolean => objects(mapping(entry).hooks).some((hook) => text(hook.command)?.startsWith(COMMAND));

function settingsIn(path: string): Record_ {
  try {
    const settings: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (isObject(settings)) return settings;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  throw new Error(`${path} does not hold a JSON object of settings`);
}

export function install({ policy, deny }: Options, folder: string): string {
  const path = join(folder, ".claude", "settings.json");
  const settings = existsSync(path) ? settingsIn(path) : {};
  const hooks = mapping(settings.hooks);
  const command = [COMMAND, ...(policy === undefined ? [] : ["--policy", quoted(policy)]), ...(deny ? ["--deny"] : [])].join(" ");
  const guard = { matcher: policy === undefined ? CHANGES : EVERYTHING, hooks: [{ type: "command", command }] };
  const kept = list(hooks.PreToolUse).filter((entry) => !isGuard(entry));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify({ ...settings, hooks: { ...hooks, PreToolUse: [...kept, guard] } }, null, 2)}\n`);
  return path;
}
