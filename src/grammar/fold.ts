import { append } from "../collections";
import { choice, parallel, repeat, sequence, type Node } from "./ast";
import { print } from "./print";

export function fold(node: Node): Node {
  switch (node.t) {
    case "step":
      return node.body ? { ...node, body: fold(node.body) } : node;
    case "seq": {
      let items = node.items.map(fold);
      for (let folded = tandem(items); folded.length < items.length; folded = tandem(items)) items = folded;
      return sequence(items);
    }
    case "par":
      return collapse(node.items.map(fold));
    case "alt":
      return choice(node.items.map(fold));
    case "repeat":
      return { ...node, node: fold(node.node) };
    case "gap":
      return node;
  }
}

function tandem(items: Node[]): Node[] {
  const keys = items.map(print);
  const folded: Node[] = [];
  let start = 0;
  while (start < items.length) {
    const [period, times] = longestRun(keys, start);
    folded.push(times === 1 ? items[start] : repeat(fold(sequence(items.slice(start, start + period))), times, times));
    start += period * times;
  }
  return folded;
}

function longestRun(keys: string[], start: number): [number, number] {
  let best: [number, number] = [1, 1];
  const rest = keys.length - start;
  for (let period = 1; period <= rest / 2 && best[0] * best[1] < rest; period += 1) {
    let times = 1;
    while ((times + 1) * period <= rest && repeats(keys, start, start + times * period, period)) times += 1;
    if (times > 1 && period * times > best[0] * best[1]) best = [period, times];
  }
  return best;
}

function repeats(keys: string[], from: number, to: number, length: number): boolean {
  for (let k = 0; k < length; k += 1) if (keys[from + k] !== keys[to + k]) return false;
  return true;
}

function collapse(branches: Node[]): Node {
  const groups = new Map<string, Node[]>();
  for (const branch of branches) append(groups, print(branch), branch);
  return parallel([...groups.values()].map((group) => (group.length === 1 ? group[0] : repeat(group[0], group.length, group.length, true))));
}
