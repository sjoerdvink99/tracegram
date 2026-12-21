import { stats as table } from "../text/stats";
import { print } from "./ansi";
import { corpus } from "./corpus";
import type { Options } from "./options";

export async function stats(options: Options): Promise<number> {
  print(table(await corpus(options)));
  return 0;
}
