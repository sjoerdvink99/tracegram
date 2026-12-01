export const ASSETS = "https://raw.githubusercontent.com/sjoerdvink99/tracegram/main/docs/assets/";

type Item = Record<string, unknown>;

export function served<T extends object>(spec: T, root: string): T {
  const item: Item = { ...(spec as Item) };
  const data = item.data as Item | undefined;
  if (typeof data?.url === "string" && data.url.startsWith(ASSETS)) item.data = { ...data, url: root + data.url.slice(ASSETS.length) };
  for (const key of ["vconcat", "hconcat"]) if (Array.isArray(item[key])) item[key] = (item[key] as Item[]).map((part) => served(part, root));
  if (typeof item.spec === "object" && item.spec !== null) item.spec = served(item.spec as Item, root);
  return item as T;
}
