import { stats as table, summarized } from "../text/stats";
import { print } from "./ansi";
import { corpus } from "./corpus";
import type { Options } from "./options";

export async function stats(options: Options): Promise<number> {
  const summary = summarized(await corpus(options));
  if (options.json) console.log(JSON.stringify(summary, null, 2));
  else print(table(summary));
  return 0;
}
