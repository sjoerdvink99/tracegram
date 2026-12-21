import { closeSync, existsSync, openSync, readdirSync, readSync, statSync, type Dirent } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import { NEARBY } from "../text/scene";
import { FILES, companions, isFolder, label } from "./sources";

export type Session = { path: string; name: string; project: string; modified: number };

const HEAD = 16_384;
const CWD = /"cwd":("(?:[^"\\]|\\.)*")/;

const claude = () => join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"), "projects");
const codex = () => join(process.env.CODEX_HOME ?? join(homedir(), ".codex"), "sessions");

const directories = new Map<string, string>();

function directoryOf(path: string): string | null {
  const known = directories.get(path);
  if (known !== undefined) return known;
  const file = openSync(path, "r");
  try {
    const head = Buffer.alloc(HEAD);
    const found = CWD.exec(head.toString("utf8", 0, readSync(file, head, 0, HEAD, 0)));
    const directory = found ? (JSON.parse(found[1]) as string) : null;
    if (directory) directories.set(path, directory);
    return directory;
  } finally {
    closeSync(file);
  }
}

export const projectOf = (session: Session): string => basename(directoryOf(session.path) ?? session.project);

export function touched(path: string): { version: string; modified: number } {
  const files = [path, ...companions(path)].map((file) => statSync(file));
  return { version: `${path} ${files.map(({ size, mtimeMs }) => `${size}:${mtimeMs}`).join(" ")}`, modified: Math.max(...files.map(({ mtimeMs }) => mtimeMs)) };
}

export function sessions(source: string): Session[] {
  const files = isFolder(source) ? walk(source) : [source];
  return files
    .map((path) => ({ path, name: label(path), project: basename(dirname(path)), modified: statSync(path).mtimeMs }))
    .sort((a, b) => b.modified - a.modified);
}

export function neighbors(path: string, modified: number): string[] {
  const folder = dirname(path);
  return readdirSync(folder)
    .filter((name) => extname(name) === ".jsonl")
    .map((name) => join(folder, name))
    .filter((other) => other !== path && Math.abs(statSync(other).mtimeMs - modified) < NEARBY)
    .sort();
}

function walk(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry: Dirent) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === "subagents" ? [] : walk(path);
    return entry.isFile() && FILES.has(extname(entry.name)) ? [path] : [];
  });
}

function ancestors(directory: string): string[] {
  const parent = dirname(directory);
  return directory === homedir() || parent === directory ? [] : [directory, ...ancestors(parent)];
}

export function sessionsOf(directory: string): Session[] {
  const recorded = isFolder(codex()) ? sessions(codex()) : [];
  for (const each of [directory, ...ancestors(dirname(directory))]) {
    const folder = join(claude(), each.replace(/[^A-Za-z0-9]/g, "-"));
    const found = [...(isFolder(folder) ? sessions(folder) : []), ...recorded.filter((session) => directoryOf(session.path) === each)];
    if (found.length) return found.sort((a, b) => b.modified - a.modified);
  }
  return [];
}

export const everySession = (): Session[] =>
  [claude(), codex()]
    .filter(existsSync)
    .flatMap(sessions)
    .sort((a, b) => b.modified - a.modified);
