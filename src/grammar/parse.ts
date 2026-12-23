import {
  ACTORS,
  ANY,
  GAP,
  MAX_CLAUSES,
  MAX_DEPTH,
  MAX_STEPS,
  ORDERS,
  choice,
  parallel,
  repeat,
  sequence,
  step,
  type Actor,
  type Clause,
  type Node,
  type Order,
  type Policy,
  type Rep,
  type Repeat,
  type Sig,
  type Step,
} from "./ast";

const SPACE = /[ \t\n\r]*/y;
const TOKEN = /(\.\.\.|->|=>|\|\||[|(){}[\]*+?!,:.~@&])|([0-9]+)|([A-Za-z_][A-Za-z0-9_]*)|(\$[A-Za-z_][A-Za-z0-9_]*)|("(?:[^"\\\n]|\\.)*")/y;

const JOINS = new Map<string, (nodes: Node[]) => Node>([
  ["->", sequence],
  ["||", parallel],
  ["|", choice],
]);

const QUANTIFIERS = new Set(["every", "no"]);
const REPEATS = new Set(["*", "+", "?", "[", "{"]);
const BOUNDED = new Set(["number", ",", "}"]);
const KINDS: Record<string, string> = { end: "end of input", name: "a name", number: "a count", variable: "a variable", string: "a string" };

type Token = { kind: string; value: string; at: number; source: string };

export class ParseError extends Error {
  constructor(
    readonly reason: string,
    readonly position: number,
    readonly text: string,
  ) {
    super(`${reason} at ${position}\n  ${text}\n  ${" ".repeat(position)}^`);
    this.name = "ParseError";
  }
}

const described = (kind: string) => KINDS[kind] ?? `'${kind}'`;
const shown = (token: Token) => (token.kind === "end" ? described("end") : `'${token.source}'`);

function unquoted(text: string, at: number, raw: string): string {
  try {
    return JSON.parse(raw) as string;
  } catch {
    throw new ParseError("invalid string", at, text);
  }
}

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let position = 0;
  for (;;) {
    SPACE.lastIndex = position;
    SPACE.exec(text);
    position = SPACE.lastIndex;
    if (position >= text.length) break;
    TOKEN.lastIndex = position;
    const match = TOKEN.exec(text);
    if (!match) throw new ParseError("unexpected character", position, text);
    const [source, symbol, number, , variable, quoted] = match;
    const value = quoted ? unquoted(text, position, quoted) : source;
    const found = symbol ?? (number ? "number" : variable ? "variable" : quoted ? "string" : "name");
    tokens.push({ kind: found, value, at: position, source });
    position = TOKEN.lastIndex;
  }
  return [...tokens, { kind: "end", value: "", at: text.length, source: "" }];
}

function requireString(text: unknown, caller: string): asserts text is string {
  if (typeof text !== "string") throw new TypeError(`${caller} expects a string, found ${text === null ? "null" : typeof text}`);
}

export function parse(text: string): Node {
  requireString(text, "parse");
  return new Parser(text).expression();
}

export function parsePolicy(text: string): Policy {
  requireString(text, "parsePolicy");
  return new Parser(text).policy();
}

class Parser {
  private tokens: Token[];
  private index = 0;
  private depth = 0;

  constructor(private text: string) {
    this.tokens = tokenize(text);
  }

  expression(): Node {
    const node = this.process();
    this.expect("end");
    return node;
  }

  policy(): Policy {
    const clauses = [this.clause()];
    while (this.accept("&")) {
      if (clauses.length === MAX_CLAUSES) this.fail(this.peek().at, `more than ${MAX_CLAUSES} clauses`);
      clauses.push(this.clause());
    }
    this.expect("end");
    return clauses;
  }

  private clause(): Clause {
    const token = this.peek();
    if (token.kind !== "name" || !QUANTIFIERS.has(token.value)) return { t: "design", process: this.process() };
    this.index += 1;
    const every = token.value === "every";
    const at = this.peek().at;
    const left = this.process();
    if (!every && !this.ordering()) return { t: "absent", pattern: left };
    const first = this.single(left, at);
    const order = this.order();
    const next = this.peek().at;
    return { t: "rule", every, left: first, order, right: this.single(this.process(), next) };
  }

  private single(node: Node, at: number): Step {
    if (node.t !== "step") this.fail(at, "a rule relates one step to another");
    return node;
  }

  private ordering(): boolean {
    const token = this.peek();
    return token.kind === "name" && (ORDERS as readonly string[]).includes(token.value);
  }

  private order(): Order {
    const token = this.peek();
    if (!this.ordering()) this.fail(token.at, `expected after, before or with, found ${shown(token)}`);
    this.index += 1;
    return token.value as Order;
  }

  private process(): Node {
    const first = this.term();
    const operator = this.peek().kind;
    const join = JOINS.get(operator);
    if (!join) return first;
    const items = [first];
    while (this.accept(operator)) items.push(this.term());
    const next = this.peek();
    if (JOINS.has(next.kind)) this.fail(next.at, `cannot mix "${operator}" and "${next.kind}" without parentheses`);
    return join(items);
  }

  private term(): Node {
    if (this.peek().kind === "...") return this.gap();
    let node = this.peek().kind === "(" ? this.nested("(", ")") : this.step();
    for (let quantified = this.quant(node); quantified; quantified = this.quant(node)) node = quantified;
    return node;
  }

  private gap(): Node {
    this.index += 1;
    const after = this.peek();
    if (REPEATS.has(after.kind)) this.fail(after.at, "'...' already matches any number of steps");
    return GAP;
  }

  private nested(open: string, close: string): Node {
    const at = this.peek().at;
    this.expect(open);
    if (++this.depth > MAX_DEPTH) this.fail(at, `nested more than ${MAX_DEPTH} levels deep`);
    const node = this.process();
    this.expect(close);
    this.depth -= 1;
    return node;
  }

  private step(): Step {
    const at = this.peek().at;
    const negated = this.accept("~");
    if (negated && this.peek().kind === "(") this.fail(at, "'~' applies to one step, not to a group");
    const token = this.peek();
    if (token.kind !== "name") this.fail(token.at, `expected a step, found ${shown(token)}`);
    const actor = token.value;
    if (QUANTIFIERS.has(actor)) this.fail(at, `'${actor}' starts a rule, which belongs in a policy`);
    if (![...ACTORS, ANY].includes(actor as Actor)) this.fail(at, `unknown actor '${actor}', expected one of ${ACTORS.join(", ")}`);
    if (negated && actor === ANY) this.fail(at, "'~_' matches no step");
    this.index += 1;
    const name = this.accept(".") ? this.key() : null;
    const resource = this.accept("@") ? this.key() : null;
    const sig = this.peek().kind === "(" ? this.sig() : null;
    const body = this.peek().kind === "{" && !this.bounded() ? this.nested("{", "}") : null;
    const passed = this.accept("~");
    const failed = passed ? !this.expect("!") : this.accept("!");
    return step(actor as Actor, { name, resource, sig, body, failed, passed, negated });
  }

  private key(): string {
    const token = this.peek();
    if (token.kind === "variable") {
      this.index += 1;
      return token.value;
    }
    if (token.kind !== "string") return this.expect("name");
    if (!token.value) this.fail(token.at, "a key cannot be empty");
    if (token.value.startsWith("$")) this.fail(token.at, "a quoted key cannot start with '$', which marks a variable");
    this.index += 1;
    return token.value;
  }

  private sig(): Sig {
    this.expect("(");
    const inputs = this.reps(")", "=>");
    const outputs = this.accept("=>") ? this.reps(")") : [];
    this.expect(")");
    return { inputs, outputs };
  }

  private reps(...stops: string[]): Rep[] {
    if (stops.includes(this.peek().kind)) return [];
    const reps = [this.rep()];
    while (this.accept(",")) reps.push(this.rep());
    return reps;
  }

  private rep(): Rep {
    const role = this.expect("name");
    const medium = this.accept(":") ? this.expect("name") : null;
    const many = this.accept("[");
    if (many) this.expect("]");
    return { role, medium, many };
  }

  private quant(node: Node): Node | null {
    if (this.accept("*")) return repeat(node, 0, null);
    if (this.accept("+")) return repeat(node, 1, null);
    if (this.accept("?")) return repeat(node, 0, 1);
    if (this.peek().kind === "[") return this.bounds(node, "[", "]");
    return this.peek().kind === "{" ? this.bounds(node, "{", "}") : null;
  }

  private bounded(): boolean {
    return BOUNDED.has(this.peek(1).kind);
  }

  private bounds(node: Node, open: string, close: string): Repeat {
    const at = this.peek().at;
    const inParallel = open === "[";
    this.expect(open);
    if (inParallel && this.accept(close)) return repeat(node, 0, null, true);
    const lo = this.count();
    let hi: number | null = lo;
    if (this.accept(",")) hi = this.peek().kind === "number" ? this.count() : null;
    this.expect(close);
    if (hi !== null && hi < lo) this.fail(at, `empty bound ${open}${lo},${hi}${close}`);
    return repeat(node, lo, hi, inParallel);
  }

  private count(): number {
    const at = this.peek().at;
    const value = this.expect("number");
    const n = value.length > 9 ? Infinity : Number(value);
    if (n > MAX_STEPS) this.fail(at, `count above ${MAX_STEPS}`);
    return n;
  }

  private peek(ahead = 0): Token {
    return this.tokens[Math.min(this.index + ahead, this.tokens.length - 1)];
  }

  private accept(kind: string): boolean {
    if (this.peek().kind !== kind) return false;
    this.index += 1;
    return true;
  }

  private expect(wanted: string): string {
    const token = this.peek();
    if (token.kind !== wanted) this.fail(token.at, `expected ${described(wanted)}, found ${shown(token)}`);
    this.index += 1;
    return token.value;
  }

  private fail(at: number, reason: string): never {
    throw new ParseError(reason, at, this.text);
  }
}
