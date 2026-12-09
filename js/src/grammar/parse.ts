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
const TOKEN = /(\.\.\.|->|=>|\|\||[|(){}[\]*+?!,:.~@$&])|([0-9]+)|([A-Za-z_][A-Za-z0-9_]*)|("(?:[^"\\\n]|\\.)*")/y;

const JOINS = new Map<string, (nodes: Node[]) => Node>([
  ["->", sequence],
  ["||", parallel],
  ["|", choice],
]);

const QUANTIFIERS = new Set(["every", "no"]);

type Token = { kind: string; value: string; at: number };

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

function pointer(text: string, at: number, message: string): ParseError {
  return new ParseError(message, at, text);
}

function unquoted(text: string, at: number, raw: string): string {
  try {
    return JSON.parse(raw) as string;
  } catch {
    throw pointer(text, at, "invalid string");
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
    if (!match) throw pointer(text, position, "unexpected character");
    const [value, symbol, number, , quoted] = match;
    if (quoted) tokens.push({ kind: "string", value: unquoted(text, position, quoted), at: position });
    else tokens.push({ kind: symbol ?? (number ? "number" : "name"), value, at: position });
    position = TOKEN.lastIndex;
  }
  return [...tokens, { kind: "end", value: "", at: text.length }];
}

const expected = (text: unknown, what: string) => {
  if (typeof text !== "string") throw new TypeError(`${what} expects a string, found ${text === null ? "null" : typeof text}`);
};

export function parse(text: string): Node {
  expected(text, "parse");
  return new Parser(text).expression();
}

export function parsePolicy(text: string): Policy {
  expected(text, "parsePolicy");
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
      if (clauses.length === MAX_CLAUSES) throw pointer(this.text, this.peek().at, `more than ${MAX_CLAUSES} clauses`);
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
    if (node.t !== "step") throw pointer(this.text, at, "a rule relates one step to another");
    return node;
  }

  private ordering(): boolean {
    const token = this.peek();
    return token.kind === "name" && (ORDERS as readonly string[]).includes(token.value);
  }

  private order(): Order {
    const token = this.peek();
    if (!this.ordering()) throw pointer(this.text, token.at, `expected ${ORDERS.join(", ")}`);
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
    if (JOINS.has(next.kind)) throw pointer(this.text, next.at, `cannot mix "${operator}" and "${next.kind}" without parentheses`);
    return join(items);
  }

  private term(): Node {
    if (this.peek().kind === "...") return this.gap();
    let node = this.unit();
    for (let quantified = this.quant(node); quantified; quantified = this.quant(node)) node = quantified;
    return node;
  }

  private gap(): Node {
    this.index += 1;
    const after = this.peek();
    if (["*", "+", "?", "[", "{"].includes(after.kind)) throw pointer(this.text, after.at, "'...' already matches any number of steps");
    return GAP;
  }

  private unit(): Node {
    if (this.peek().kind !== "(") return this.step();
    return this.nested("(", ")");
  }

  private nested(open: string, close: string): Node {
    const at = this.peek().at;
    this.expect(open);
    if (++this.depth > MAX_DEPTH) throw pointer(this.text, at, `nested more than ${MAX_DEPTH} levels deep`);
    const node = this.process();
    this.expect(close);
    this.depth -= 1;
    return node;
  }

  private step(): Step {
    const at = this.peek().at;
    const negated = this.accept("~");
    if (negated && this.peek().kind === "(") throw pointer(this.text, at, "'~' applies to one step, not to a group");
    const actor = this.expect("name");
    if (QUANTIFIERS.has(actor)) throw pointer(this.text, at, `'${actor}' starts a rule, which belongs in a policy`);
    if (![...ACTORS, ANY].includes(actor as Actor)) {
      throw pointer(this.text, at, `unknown actor '${actor}', expected one of ${ACTORS.join(", ")}`);
    }
    if (negated && actor === ANY) throw pointer(this.text, at, "'~_' matches no step");
    const name = this.accept(".") ? this.key(false) : null;
    const resource = this.accept("@") ? this.key(true) : null;
    const sig = this.peek().kind === "(" ? this.sig() : null;
    const body = this.peek().kind === "{" && this.peek(1).kind !== "number" ? this.nested("{", "}") : null;
    return step(actor as Actor, { name, resource, sig, body, failed: this.accept("!"), negated });
  }

  private key(quotable: boolean): string {
    if (this.accept("$")) return `$${this.expect("name")}`;
    const token = this.peek();
    if (!quotable || token.kind !== "string") return this.expect("name");
    if (!token.value) throw pointer(this.text, token.at, "a key cannot be empty");
    if (token.value.startsWith("$")) throw pointer(this.text, token.at, "a quoted key cannot start with '$', which marks a variable");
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
    const many = this.accept("[") && Boolean(this.expect("]"));
    return { role, medium, many };
  }

  private quant(node: Node): Node | null {
    if (this.accept("*")) return repeat(node, 0, null);
    if (this.accept("+")) return repeat(node, 1, null);
    if (this.accept("?")) return repeat(node, 0, 1);
    if (this.peek().kind === "[") return this.bounds(node, "[", "]");
    return this.peek().kind === "{" ? this.bounds(node, "{", "}") : null;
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
    if (hi !== null && hi < lo) throw pointer(this.text, at, `empty bound ${open}${lo},${hi}${close}`);
    return repeat(node, lo, hi, inParallel);
  }

  private count(): number {
    const at = this.peek().at;
    const value = this.expect("number");
    const n = value.length > 9 ? Infinity : Number(value);
    if (n > MAX_STEPS) throw pointer(this.text, at, `count above ${MAX_STEPS}`);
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

  private expect(kind: string): string {
    const token = this.peek();
    if (token.kind !== kind) {
      throw pointer(this.text, token.at, `expected ${kind}, found ${token.kind === "end" ? "end of input" : `'${token.value}'`}`);
    }
    this.index += 1;
    return token.value;
  }
}
