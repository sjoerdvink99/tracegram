import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join, sep } from "node:path";
import { inflateRawSync } from "node:zlib";
import type { Format, Mapping } from "./spec";
import { read } from "./standards/read";
import { records as parsed } from "./standards/records";
import type { TracedRun } from "./standards/runs";

const FILES = new Set([".json", ".jsonl", ".eval", ".traj"]);
const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const STORED = 0;
const DEFLATED = 8;

export const isFolder = (path: string): boolean => existsSync(path) && statSync(path).isDirectory();

export const isUrl = (source: string): boolean => /^https?:\/\//i.test(source);

export const label = (path: string): string => basename(path.replace(/[\\/]+$/, ""), extname(path));

export async function records(source: string): Promise<unknown[]> {
  if (isUrl(source)) return decoded(await fetched(source));
  const companions = join(source.slice(0, source.length - extname(source).length), "subagents");
  const extra = extname(source) === ".jsonl" && isFolder(companions) ? sorted(readdirSync(companions).filter((name) => name.endsWith(".jsonl"))) : [];
  return [...decoded(readFileSync(source)), ...extra.flatMap((name) => parsed(readFileSync(join(companions, name), "utf8")))];
}

export async function runs(source: string, how?: Format | Mapping): Promise<TracedRun[]> {
  if (!isFolder(source)) return read(await records(source), how);
  const found: TracedRun[] = [];
  for (const file of sorted(readdirSync(source, { recursive: true }).map(String))) {
    const parts = file.split(sep);
    const full = join(source, file);
    if (!FILES.has(extname(file)) || parts.at(-2) === "subagents" || !statSync(full).isFile()) continue;
    found.push(...unique(found, read(await records(full), how), label(file)));
  }
  return found;
}

async function fetched(url: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`cannot fetch ${url}: ${response.status} ${response.statusText}`.trimEnd());
  return Buffer.from(await response.arrayBuffer());
}

const decoded = (content: Buffer): unknown[] =>
  content.length >= 4 && content.readUInt32LE(0) === LOCAL ? entries(content).flatMap((text) => parsed(text)) : parsed(content.toString("utf8"));

const SPAN = /^(\d+(?:\.\d+)?)([dh])$/;
const DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{3}|\.\d{6})?)?)?(Z|[+-]\d{2}:\d{2})?$/;

function moment(when: string, now: number): number {
  const span = SPAN.exec(when);
  if (span) return now - Number(span[1]) * (span[2] === "d" ? 86_400 : 3_600);
  const date = DATE.exec(when);
  const found = date ? Date.parse(date[1] && !date[4] ? `${when}Z` : when) / 1000 : NaN;
  if (!Number.isFinite(found)) throw new Error(`--since expects a date such as 2026-12-01, or a span such as 7d or 12h, found ${JSON.stringify(when)}`);
  return found;
}

export function since(found: TracedRun[], when: string, now: number, untimed: (count: number) => void): TracedRun[] {
  const from = moment(when, now);
  const start = (run: TracedRun) => Math.min(...run.time.flatMap((interval) => (interval ? [interval[0]] : [])));
  const missing = found.filter((run) => !Number.isFinite(start(run))).length;
  if (missing) untimed(missing);
  return found.filter((run) => !Number.isFinite(start(run)) || start(run) >= from);
}

export function unique(earlier: TracedRun[], later: TracedRun[], prefix: string): TracedRun[] {
  const seen = new Set(earlier.map((run) => run.id));
  return later.map((run) => {
    const found = seen.has(run.id) ? { ...run, id: `${prefix}/${run.id}` } : run;
    seen.add(found.id);
    return found;
  });
}

const sorted = (paths: string[]): string[] =>
  paths
    .map((path) => ({ path, key: path.split(sep).join("\u0000") }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(({ path }) => path);

function entries(archive: Buffer): string[] {
  let end = archive.length - 22;
  while (end >= 0 && archive.readUInt32LE(end) !== END) end -= 1;
  if (end < 0) return [];
  const found: [string, string][] = [];
  let at = archive.readUInt32LE(end + 16);
  for (let count = archive.readUInt16LE(end + 10); count > 0 && archive.readUInt32LE(at) === CENTRAL; count -= 1) {
    const method = archive.readUInt16LE(at + 10);
    const size = archive.readUInt32LE(at + 20);
    const length = archive.readUInt16LE(at + 28);
    const local = archive.readUInt32LE(at + 42);
    const name = archive.toString("utf8", at + 46, at + 46 + length);
    at += 46 + length + archive.readUInt16LE(at + 30) + archive.readUInt16LE(at + 32);
    if (!name.startsWith("samples/") || !name.endsWith(".json") || ![STORED, DEFLATED].includes(method)) continue;
    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    const data = archive.subarray(start, start + size);
    found.push([name, (method === DEFLATED ? inflateRawSync(data) : data).toString("utf8")]);
  }
  return found.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, text]) => text);
}
