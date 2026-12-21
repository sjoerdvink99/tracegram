import { ACTORS } from "../grammar/ast";
import { isObject } from "./records";

export type TimeUnit = "s" | "ms" | "us" | "ns";
export type ActorChannel = { field: string; map?: Record<string, string | null> };
export type NameChannel = { field: string; map?: Record<string, string | null> };
export type FailedChannel = { field: string; equal: string | number | boolean };
export type TimeChannel = { field: string; unit: TimeUnit };

export type Mapping = {
  actor: string | ActorChannel;
  name?: string | NameChannel;
  resource?: string;
  run?: string;
  step?: string;
  parent?: string;
  start?: string | TimeChannel;
  end?: string | TimeChannel;
  failed?: string | FailedChannel;
};

type Value = Record<string, unknown>;
type Check = (value: unknown, path: string) => void;

const UNITS = ["s", "ms", "us", "ns"];
const TARGET = new RegExp(`^(${ACTORS.join("|")})(\\.\\S.*)?$`);

const describe = (value: unknown) => (value === null ? "null" : Array.isArray(value) ? "an array" : typeof value);

function fail(path: string, reason: string): never {
  throw new TypeError(`${path}: ${reason}`);
}

function known(value: Value, keys: string[], path: string): void {
  for (const key of Object.keys(value)) if (!keys.includes(key)) fail(`${path}.${key}`, `unknown property, expected one of ${keys.join(", ")}`);
}

const field: Check = (value, path) => {
  if (typeof value !== "string" || !value) fail(path, `expected a field name, found ${value === "" ? "an empty string" : describe(value)}`);
};

const channel =
  (option: string, check: Check): Check =>
  (value, path) => {
    if (!isObject(value)) return field(value, path);
    known(value, ["field", option], path);
    field(value.field, `${path}.field`);
    check(value[option], `${path}.${option}`);
  };

const renamed =
  (isTarget: (target: string) => boolean, expected: string): Check =>
  (value, path) => {
    if (value === undefined) return;
    if (!isObject(value)) fail(path, `expected an object, found ${describe(value)}`);
    for (const [key, target] of Object.entries(value))
      if (target !== null && !(typeof target === "string" && isTarget(target)))
        fail(`${path}.${key}`, `expected ${expected}, or null, found ${JSON.stringify(target)}`);
  };

const time = channel("unit", (unit, path) => {
  if (!UNITS.includes(unit as string)) fail(path, `expected one of ${UNITS.join(", ")}, found ${JSON.stringify(unit) ?? "nothing"}`);
});

const CHANNELS: Record<keyof Mapping, Check> = {
  actor: channel(
    "map",
    renamed((target) => TARGET.test(target), 'an actor such as "model" or "tool.search"'),
  ),
  name: channel(
    "map",
    renamed((target) => target.trim() !== "", 'a name such as "search"'),
  ),
  resource: field,
  run: field,
  step: field,
  parent: field,
  start: time,
  end: time,
  failed: channel("equal", (value, path) => {
    if (!["string", "number", "boolean"].includes(typeof value)) fail(path, `expected a string, number or boolean, found ${describe(value)}`);
  }),
};

export function checkMapping(value: unknown): Mapping {
  const path = "trace";
  if (!isObject(value)) fail(path, `expected an object of channels, found ${describe(value)}`);
  known(value, Object.keys(CHANNELS), path);
  for (const [key, check] of Object.entries(CHANNELS)) if (key === "actor" || value[key] !== undefined) check(value[key], `${path}.${key}`);
  return value as Mapping;
}
