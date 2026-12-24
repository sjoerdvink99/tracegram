// src/text/line.ts
var span = (text2, tone = "plain") => ({ text: text2, tone });
var width = (line) => line.reduce((total, { text: text2 }) => total + text2.length, 0);
function joined(line) {
  const found = [];
  for (const { text: text2, tone, marked: marked2 } of line) {
    const last = found.at(-1);
    if (last?.tone === tone && Boolean(last.marked) === Boolean(marked2)) last.text += text2;
    else found.push({ text: text2, tone, ...marked2 ? { marked: marked2 } : {} });
  }
  return found;
}
function clipped(line, columns) {
  let room = columns;
  return line.flatMap((each) => {
    if (room <= 0) return [];
    const text2 = each.text.length > room ? `${each.text.slice(0, room - 1)}\u2026` : each.text;
    room -= each.text.length;
    return [{ ...each, text: text2 }];
  });
}
var EIGHTHS = " \u258F\u258E\u258D\u258C\u258B\u258A\u2589\u2588";
var FULL = 8;
var eighths = (share, cells) => share > 0 ? Math.max(1, Math.round(share * cells * FULL)) : 0;
function bar(share, columns) {
  const filled = eighths(share, columns);
  return `${EIGHTHS[FULL].repeat(Math.floor(filled / FULL))}${EIGHTHS[filled % FULL].trim()}`.padEnd(columns);
}
var UUID = /^([0-9a-f]{8})-[0-9a-f-]{27}$/;
var short = (id) => UUID.exec(id)?.[1] ?? id;
var timeOf = (seconds2) => new Date(seconds2 * 1e3).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
function duration(seconds2) {
  if (seconds2 < 10) return `${seconds2.toFixed(1)}s`;
  if (seconds2 < 60) return `${Math.round(seconds2)}s`;
  const minutes = Math.round(seconds2 / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}
var plural = (count, one, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

// src/collections.ts
function append(map, key2, value) {
  const list2 = map.get(key2);
  if (list2) list2.push(value);
  else map.set(key2, [value]);
}
function remember(cache, key2, compute) {
  const found = cache.get(key2);
  if (found !== void 0) return found;
  const value = compute();
  cache.set(key2, value);
  return value;
}

// src/grammar/ast.ts
var ACTORS = ["model", "tool", "agent", "human", "code"];
var ANY = "_";
var ORDERS = ["after", "before", "with"];
var EMPTY = { t: "seq", items: [] };
var GAP = { t: "gap" };
var MAX_DEPTH = 64;
var MAX_STEPS = 1e5;
var MAX_CLAUSES = 1e3;
var isVariable = (key2) => key2 !== null && key2.startsWith("$");
function step(actor, fields = {}) {
  return { t: "step", actor, name: null, resource: null, sig: null, body: null, failed: false, passed: false, negated: false, ...fields };
}
var isEmpty = (node) => node.t === "seq" && node.items.length === 0;
var flatten = (t, nodes) => nodes.flatMap((node) => node.t === t ? node.items : [node]);
function sequence(nodes) {
  const items = flatten("seq", nodes);
  if (!items.length) return EMPTY;
  return items.length === 1 ? items[0] : { t: "seq", items };
}
function parallel(nodes) {
  const items = flatten(
    "par",
    nodes.filter((node) => !isEmpty(node))
  );
  if (!items.length) return EMPTY;
  return items.length === 1 ? items[0] : { t: "par", items };
}
function choice(nodes) {
  const items = flatten("alt", nodes);
  return items.length === 1 ? items[0] : { t: "alt", items };
}
function repeat(node, lo, hi, inParallel = false) {
  return { t: "repeat", node, lo, hi, parallel: inParallel };
}
function children(node) {
  switch (node.t) {
    case "step":
      return node.body ? [node.body] : [];
    case "repeat":
      return [node.node];
    case "gap":
      return [];
    default:
      return node.items;
  }
}
var COUNTS = /* @__PURE__ */ new WeakMap();
var stepCount = (node) => remember(COUNTS, node, () => (node.t === "step" ? 1 : 0) + children(node).reduce((total, child) => total + stepCount(child), 0));
function placed(items, base) {
  let at = base;
  return items.map((item) => {
    const start2 = at;
    at += stepCount(item);
    return [item, start2];
  });
}
function steps(node, depth = 0, found = []) {
  if (node.t === "step") found.push([node, depth]);
  for (const child of children(node)) steps(child, node.t === "step" ? depth + 1 : depth, found);
  return found;
}

// src/grammar/parse.ts
var SPACE = /[ \t\n\r]*/y;
var TOKEN = /(\.\.\.|->|=>|\|\||[|(){}[\]*+?!,:.~@&])|([0-9]+)|([A-Za-z_][A-Za-z0-9_]*)|(\$[A-Za-z_][A-Za-z0-9_]*)|("(?:[^"\\\n]|\\.)*")/y;
var JOINS = /* @__PURE__ */ new Map([
  ["->", sequence],
  ["||", parallel],
  ["|", choice]
]);
var QUANTIFIERS = /* @__PURE__ */ new Set(["every", "no"]);
var REPEATS = /* @__PURE__ */ new Set(["*", "+", "?", "[", "{"]);
var BOUNDED = /* @__PURE__ */ new Set(["number", ",", "}"]);
var KINDS = { end: "end of input", name: "a name", number: "a count", variable: "a variable", string: "a string" };
var ParseError = class extends Error {
  constructor(reason, position, text2) {
    super(`${reason} at ${position}
  ${text2}
  ${" ".repeat(position)}^`);
    this.reason = reason;
    this.position = position;
    this.text = text2;
    this.name = "ParseError";
  }
};
var described = (kind) => KINDS[kind] ?? `'${kind}'`;
var shown = (token) => token.kind === "end" ? described("end") : `'${token.source}'`;
function unquoted(text2, at, raw) {
  try {
    return JSON.parse(raw);
  } catch {
    throw new ParseError("invalid string", at, text2);
  }
}
function tokenize(text2) {
  const tokens = [];
  let position = 0;
  for (; ; ) {
    SPACE.lastIndex = position;
    SPACE.exec(text2);
    position = SPACE.lastIndex;
    if (position >= text2.length) break;
    TOKEN.lastIndex = position;
    const match = TOKEN.exec(text2);
    if (!match) throw new ParseError("unexpected character", position, text2);
    const [source, symbol, number, , variable, quoted] = match;
    const value = quoted ? unquoted(text2, position, quoted) : source;
    const found = symbol ?? (number ? "number" : variable ? "variable" : quoted ? "string" : "name");
    tokens.push({ kind: found, value, at: position, source });
    position = TOKEN.lastIndex;
  }
  return [...tokens, { kind: "end", value: "", at: text2.length, source: "" }];
}
function requireString(text2, caller) {
  if (typeof text2 !== "string") throw new TypeError(`${caller} expects a string, found ${text2 === null ? "null" : typeof text2}`);
}
function parse(text2) {
  requireString(text2, "parse");
  return new Parser(text2).expression();
}
function parsePolicy(text2) {
  requireString(text2, "parsePolicy");
  return new Parser(text2).policy();
}
var Parser = class {
  constructor(text2) {
    this.text = text2;
    this.tokens = tokenize(text2);
  }
  tokens;
  index = 0;
  depth = 0;
  expression() {
    const node = this.process();
    this.expect("end");
    return node;
  }
  policy() {
    const clauses = [this.clause()];
    while (this.accept("&")) {
      if (clauses.length === MAX_CLAUSES) this.fail(this.peek().at, `more than ${MAX_CLAUSES} clauses`);
      clauses.push(this.clause());
    }
    this.expect("end");
    return clauses;
  }
  clause() {
    const token = this.peek();
    if (token.kind !== "name" || !QUANTIFIERS.has(token.value)) return { t: "design", process: this.process() };
    this.index += 1;
    const every = token.value === "every";
    const at = this.peek().at;
    const left = this.process();
    if (!every && !this.ordering()) return { t: "absent", pattern: left };
    const first2 = this.single(left, at);
    const order = this.order();
    const next = this.peek().at;
    return { t: "rule", every, left: first2, order, right: this.single(this.process(), next) };
  }
  single(node, at) {
    if (node.t !== "step") this.fail(at, "a rule relates one step to another");
    return node;
  }
  ordering() {
    const token = this.peek();
    return token.kind === "name" && ORDERS.includes(token.value);
  }
  order() {
    const token = this.peek();
    if (!this.ordering()) this.fail(token.at, `expected after, before or with, found ${shown(token)}`);
    this.index += 1;
    return token.value;
  }
  process() {
    const first2 = this.term();
    const operator = this.peek().kind;
    const join = JOINS.get(operator);
    if (!join) return first2;
    const items = [first2];
    while (this.accept(operator)) items.push(this.term());
    const next = this.peek();
    if (JOINS.has(next.kind)) this.fail(next.at, `cannot mix "${operator}" and "${next.kind}" without parentheses`);
    return join(items);
  }
  term() {
    if (this.peek().kind === "...") return this.gap();
    let node = this.peek().kind === "(" ? this.nested("(", ")") : this.step();
    for (let quantified = this.quant(node); quantified; quantified = this.quant(node)) node = quantified;
    return node;
  }
  gap() {
    this.index += 1;
    const after2 = this.peek();
    if (REPEATS.has(after2.kind)) this.fail(after2.at, "'...' already matches any number of steps");
    return GAP;
  }
  nested(open, close) {
    const at = this.peek().at;
    this.expect(open);
    if (++this.depth > MAX_DEPTH) this.fail(at, `nested more than ${MAX_DEPTH} levels deep`);
    const node = this.process();
    this.expect(close);
    this.depth -= 1;
    return node;
  }
  step() {
    const at = this.peek().at;
    const negated = this.accept("~");
    if (negated && this.peek().kind === "(") this.fail(at, "'~' applies to one step, not to a group");
    const token = this.peek();
    if (token.kind !== "name") this.fail(token.at, `expected a step, found ${shown(token)}`);
    const actor = token.value;
    if (QUANTIFIERS.has(actor)) this.fail(at, `'${actor}' starts a rule, which belongs in a policy`);
    if (![...ACTORS, ANY].includes(actor)) this.fail(at, `unknown actor '${actor}', expected one of ${ACTORS.join(", ")}`);
    if (negated && actor === ANY) this.fail(at, "'~_' matches no step");
    this.index += 1;
    const name = this.accept(".") ? this.key() : null;
    const resource = this.accept("@") ? this.key() : null;
    const sig = this.peek().kind === "(" ? this.sig() : null;
    const body = this.peek().kind === "{" && !this.bounded() ? this.nested("{", "}") : null;
    const passed = this.accept("~");
    const failed = passed ? !this.expect("!") : this.accept("!");
    return step(actor, { name, resource, sig, body, failed, passed, negated });
  }
  key() {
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
  sig() {
    this.expect("(");
    const inputs = this.reps(")", "=>");
    const outputs = this.accept("=>") ? this.reps(")") : [];
    this.expect(")");
    return { inputs, outputs };
  }
  reps(...stops) {
    if (stops.includes(this.peek().kind)) return [];
    const reps = [this.rep()];
    while (this.accept(",")) reps.push(this.rep());
    return reps;
  }
  rep() {
    const role = this.expect("name");
    const medium = this.accept(":") ? this.expect("name") : null;
    const many = this.accept("[");
    if (many) this.expect("]");
    return { role, medium, many };
  }
  quant(node) {
    if (this.accept("*")) return repeat(node, 0, null);
    if (this.accept("+")) return repeat(node, 1, null);
    if (this.accept("?")) return repeat(node, 0, 1);
    if (this.peek().kind === "[") return this.bounds(node, "[", "]");
    return this.peek().kind === "{" ? this.bounds(node, "{", "}") : null;
  }
  bounded() {
    return BOUNDED.has(this.peek(1).kind);
  }
  bounds(node, open, close) {
    const at = this.peek().at;
    const inParallel = open === "[";
    this.expect(open);
    if (inParallel && this.accept(close)) return repeat(node, 0, null, true);
    const lo = this.count();
    let hi = lo;
    if (this.accept(",")) hi = this.peek().kind === "number" ? this.count() : null;
    this.expect(close);
    if (hi !== null && hi < lo) this.fail(at, `empty bound ${open}${lo},${hi}${close}`);
    return repeat(node, lo, hi, inParallel);
  }
  count() {
    const at = this.peek().at;
    const value = this.expect("number");
    const n = value.length > 9 ? Infinity : Number(value);
    if (n > MAX_STEPS) this.fail(at, `count above ${MAX_STEPS}`);
    return n;
  }
  peek(ahead = 0) {
    return this.tokens[Math.min(this.index + ahead, this.tokens.length - 1)];
  }
  accept(kind) {
    if (this.peek().kind !== kind) return false;
    this.index += 1;
    return true;
  }
  expect(wanted) {
    const token = this.peek();
    if (token.kind !== wanted) this.fail(token.at, `expected ${described(wanted)}, found ${shown(token)}`);
    this.index += 1;
    return token.value;
  }
  fail(at, reason) {
    throw new ParseError(reason, at, this.text);
  }
};

// src/grammar/print.ts
var IDENTIFIER = /^\$?[A-Za-z_][A-Za-z0-9_]*$/;
var rep = ({ role, medium, many }) => `${role}${medium ? `:${medium}` : ""}${many ? "[]" : ""}`;
function signature({ inputs, outputs }) {
  const parts = [inputs.map(rep).join(", "), outputs.length ? `=> ${outputs.map(rep).join(", ")}` : ""];
  return `(${parts.filter(Boolean).join(" ")})`;
}
var key = (value) => IDENTIFIER.test(value) ? value : JSON.stringify(value);
var head = (node) => `${node.negated ? "~" : ""}${node.actor}${node.name ? `.${key(node.name)}` : ""}${node.resource ? `@${key(node.resource)}` : ""}${node.sig ? signature(node.sig) : ""}`;
var outcome = ({ failed, passed }) => failed ? "!" : passed ? "~!" : "";
var label = (node) => head(node) + outcome(node);
function bound({ lo, hi, parallel: parallel2 }) {
  if (parallel2) {
    if (lo === 0 && hi === null) return "[]";
    return lo === hi ? `[${lo}]` : `[${lo},${hi ?? ""}]`;
  }
  if (lo === 0 && hi === null) return "*";
  if (lo === 1 && hi === null) return "+";
  if (lo === 0 && hi === 1) return "?";
  return lo === hi ? `{${lo}}` : `{${lo},${hi ?? ""}}`;
}
var OPERATORS = { seq: " -> ", par: " || ", alt: " | " };
function print(node) {
  switch (node.t) {
    case "step":
      return node.body ? `${head(node)}{ ${print(node.body)} }${outcome(node)}` : label(node);
    case "repeat":
      return (node.node.t === "gap" ? "(...)" : wrapped(node.node)) + bound(node);
    case "gap":
      return "...";
    default:
      return node.items.map(wrapped).join(OPERATORS[node.t]);
  }
}
var wrapped = (node) => node.t === "seq" || node.t === "par" || node.t === "alt" ? `(${print(node)})` : print(node);
function printClause(clause) {
  switch (clause.t) {
    case "design":
      return print(clause.process);
    case "absent":
      return `no ${print(clause.pattern)}`;
    case "rule":
      return `${clause.every ? "every" : "no"} ${print(clause.left)} ${clause.order} ${print(clause.right)}`;
  }
}

// src/grammar/trace.ts
var TraceError = class extends Error {
  name = "TraceError";
};
function ordered(node) {
  if (node.t !== "par") return node;
  const keyed = node.items.map((item) => [print(item), item]).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  return { ...node, items: keyed.map(([, item]) => item) };
}
function size(node) {
  switch (node.t) {
    case "step":
      if (node.actor === ANY) throw new TraceError("a trace cannot contain the wildcard '_'");
      if (node.negated) throw new TraceError(`a trace cannot contain a negated step: ${print(node)}`);
      if (node.passed) throw new TraceError(`a trace marks failures only, so it cannot contain '~!': ${print(node)}`);
      if (isVariable(node.name) || isVariable(node.resource)) throw new TraceError(`a trace cannot contain a variable: ${print(node)}`);
      return 1 + (node.body ? size(node.body) : 0);
    case "seq":
    case "par":
      return node.items.reduce((total, item) => total + size(item), 0);
    case "repeat":
      if (node.lo !== node.hi) break;
      return node.lo && node.lo * size(node.node);
    case "gap":
      throw new TraceError("a trace cannot contain '...'");
  }
  throw new TraceError(`a trace has no choice or open repetition: ${print(node)}`);
}
function ground(node) {
  if (size(node) > MAX_STEPS) throw new TraceError(`a trace has at most ${MAX_STEPS} steps`);
  return expand(node);
}
function expand(node) {
  switch (node.t) {
    case "step":
      return node.body ? { ...node, body: expand(node.body) } : node;
    case "seq":
      return sequence(node.items.map(expand));
    case "par":
      return ordered(parallel(node.items.map(expand)));
    case "repeat": {
      const copies2 = Array.from({ length: node.lo }, () => expand(node.node));
      return node.parallel ? ordered(parallel(copies2)) : sequence(copies2);
    }
    default:
      throw new TraceError(`a trace has no choice: ${print(node)}`);
  }
}
function trace(process) {
  if (typeof process === "string") return ground(parse(process));
  if (typeof process !== "object" || process === null) {
    throw new TypeError(`trace expects an expression string or a Node, found ${process === null ? "null" : typeof process}`);
  }
  return ground(process);
}
function isGround(node) {
  try {
    return size(node) <= MAX_STEPS;
  } catch {
    return false;
  }
}

// src/standards/timed.ts
var NONE = { node: EMPTY, time: [], branches: [] };
var byText = (a, b) => {
  const [x, y] = [print(a.node), print(b.node)];
  return x < y ? -1 : x > y ? 1 : 0;
};
function timedStep(actor, fields, interval2, body = NONE) {
  const inner = body.node === EMPTY ? null : body.node;
  return { node: step(actor, { ...fields, body: inner }), time: [interval2, ...body.time], branches: [] };
}
function timedSequence(parts) {
  return { node: sequence(parts.map((part) => part.node)), time: parts.flatMap((part) => part.time), branches: [] };
}
function timedParallel(parts) {
  const branches = parts.flatMap((part) => part.node.t === "par" ? part.branches : [part]).filter((part) => part.node !== EMPTY && !(part.node.t === "seq" && !part.node.items.length)).sort(byText);
  if (!branches.length) return NONE;
  if (branches.length === 1) return branches[0];
  return { node: parallel(branches.map((branch2) => branch2.node)), time: branches.flatMap((branch2) => branch2.time), branches };
}

// grammar/conventions.json
var conventions_default = {
  rules: [
    {
      standard: "OpenTelemetry GenAI",
      key: "gen_ai.operation.name",
      values: {
        chat: "model",
        text_completion: "model",
        generate_content: "model",
        embeddings: "model",
        execute_tool: "tool",
        retrieval: "tool.retrieve",
        invoke_agent: "agent",
        invoke_workflow: "code",
        create_agent: null,
        realtime_inference: "model",
        plan: "code.plan",
        invoke_runner: "code",
        user_speech: "human",
        search_memory: "tool.memory",
        create_memory: "tool.memory",
        update_memory: "tool.memory",
        upsert_memory: "tool.memory",
        delete_memory: "tool.memory",
        create_memory_store: null,
        delete_memory_store: null,
        fetch_response: null
      }
    },
    {
      standard: "OpenTelemetry MCP",
      key: "mcp.method.name",
      values: {
        "tools/call": "tool",
        "sampling/createMessage": "model",
        "elicitation/create": "human",
        "resources/read": "code.read_resource",
        "prompts/get": "code.get_prompt"
      }
    },
    {
      standard: "OpenInference",
      key: "openinference.span.kind",
      values: {
        LLM: "model",
        EMBEDDING: "model",
        TOOL: "tool",
        RETRIEVER: "tool.retrieve",
        AGENT: "agent",
        CHAIN: "code",
        RERANKER: "code.rerank",
        GUARDRAIL: "code.guardrail",
        EVALUATOR: "code.evaluate",
        DECISION: "code.decide",
        PROMPT: null
      }
    },
    {
      standard: "Langfuse",
      key: "langfuse.observation.type",
      values: {
        generation: "model",
        embedding: "model",
        tool: "tool",
        retriever: "tool.retrieve",
        agent: "agent",
        chain: "code",
        evaluator: "code.evaluate",
        guardrail: "code.guardrail",
        span: null,
        event: null
      }
    },
    {
      standard: "OpenLLMetry",
      key: "traceloop.span.kind",
      values: {
        agent: "agent",
        tool: "tool",
        workflow: "code",
        task: "code"
      }
    },
    {
      standard: "OpenLLMetry",
      key: "llm.request.type",
      values: {
        chat: "model",
        completion: "model",
        embedding: "model",
        rerank: "code.rerank"
      }
    },
    {
      standard: "Vercel AI SDK",
      key: "ai.operationId",
      values: {
        "ai.generateText.doGenerate": "model",
        "ai.streamText.doStream": "model",
        "ai.generateObject.doGenerate": "model",
        "ai.streamObject.doStream": "model",
        "ai.embed.doEmbed": "model",
        "ai.embedMany.doEmbed": "model",
        "ai.toolCall": "tool"
      }
    },
    {
      standard: "MLflow",
      key: "mlflow.spanType",
      values: {
        LLM: "model",
        CHAT_MODEL: "model",
        EMBEDDING: "model",
        TOOL: "tool",
        RETRIEVER: "tool.retrieve",
        MEMORY: "tool.memory",
        AGENT: "agent",
        CHAIN: "code",
        WORKFLOW: "code",
        TASK: "code",
        PARSER: "code.parse",
        RERANKER: "code.rerank",
        GUARDRAIL: "code.guardrail",
        EVALUATOR: "code.evaluate"
      }
    },
    {
      standard: "agentwatch",
      key: "agentwatch.actor",
      values: {
        model: "model",
        tool: "tool",
        agent: "agent",
        human: "human",
        code: "code"
      }
    }
  ],
  names: {
    tool: ["gen_ai.tool.name", "tool.name", "ai.toolCall.name", "traceloop.entity.name", "agentwatch.name"],
    agent: ["gen_ai.agent.name", "agent.name", "traceloop.entity.name", "agentwatch.name"],
    code: ["gen_ai.workflow.name", "traceloop.entity.name", "agentwatch.name"],
    model: ["agentwatch.name"],
    human: ["agentwatch.name"]
  },
  failure: {
    status: [2, "2", "ERROR", "STATUS_CODE_ERROR"],
    attributes: ["error.type", "exception.type"],
    events: ["exception"]
  },
  spans: {
    "openai-agents": {
      agent: "agent",
      function: "tool",
      generation: "model",
      response: "model",
      guardrail: "code.guardrail",
      transcription: "model",
      speech: "model",
      handoff: null,
      custom: null,
      mcp_tools: null,
      speech_group: null
    },
    langsmith: {
      llm: "model",
      embedding: "model",
      tool: "tool",
      retriever: "tool.retrieve",
      chain: "code",
      parser: "code.parse",
      prompt: null
    }
  },
  export: {
    model: "chat",
    tool: "execute_tool",
    agent: "invoke_agent",
    code: "invoke_workflow"
  },
  messages: {
    roles: {
      user: "user",
      human: "user",
      assistant: "assistant",
      model: "assistant",
      ai: "assistant",
      gpt: "assistant",
      bot: "assistant",
      chatbot: "assistant",
      tool: "tool",
      function: "tool",
      ipython: "tool",
      observation: "tool",
      system: "system",
      developer: "system"
    },
    hosted: ["web_search_call", "file_search_call", "computer_call", "code_interpreter_call", "image_generation_call", "local_shell_call", "mcp_call"],
    calls: ["tool_use", "server_tool_use", "mcp_tool_use"],
    injected: [
      "<environment_context>",
      "<user_instructions>",
      "# AGENTS.md instructions",
      "<local-command-stdout>",
      "<local-command-stderr>",
      "<system-reminder>"
    ],
    subagents: ["Task", "Agent"],
    resources: ["file_path", "notebook_path", "path", "filename"]
  },
  trajectories: {
    openhands: {
      run: "tool",
      run_ipython: "tool",
      read: "tool",
      write: "tool",
      edit: "tool",
      browse: "tool",
      browse_interactive: "tool",
      mcp: "tool",
      think: "tool",
      delegate: "agent",
      message: "model",
      finish: "model"
    }
  },
  commands: {
    shells: [
      "bash",
      "sh",
      "zsh",
      "shell",
      "powershell",
      "terminal",
      "local_shell",
      "exec_command",
      "shell_command",
      "execute_bash",
      "run_shell_command",
      "run_terminal_cmd"
    ],
    fields: ["command", "cmd"],
    setup: [
      "cd",
      "echo",
      "export",
      "for",
      "if",
      "mkdir",
      "popd",
      "printf",
      "pushd",
      "set",
      "set-location",
      "sleep",
      "source",
      "true",
      "unset",
      "until",
      "while",
      "write-host",
      "write-output"
    ],
    wrappers: ["command", "do", "env", "exec", "nohup", "sudo", "then", "time", "timeout", "xargs"],
    programs: [
      "brew",
      "bun",
      "bunx",
      "cargo",
      "docker",
      "gh",
      "git",
      "go",
      "just",
      "kubectl",
      "make",
      "npm",
      "npx",
      "pip",
      "pnpm",
      "poetry",
      "python",
      "python3",
      "uv",
      "uvx",
      "yarn"
    ]
  }
};

// src/standards/records.ts
var READ_DEPTH = 24;
var NANOSECONDS = 1e9;
var MICROSECONDS = 1e6;
var MILLISECONDS = 1e3;
var SECONDS = 1;
var EARLIEST = -62135596800;
var LATEST = 253402300799;
var ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;
var isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
var list = (value) => Array.isArray(value) ? value : [];
var objects = (value) => list(value).filter(isObject);
var mapping = (value) => isObject(value) ? value : {};
var first = (...values) => values.find((value) => value !== void 0 && value !== null) ?? null;
function truthy(value) {
  if (Array.isArray(value)) return value.length > 0;
  if (isObject(value)) return Object.keys(value).length > 0;
  return typeof value === "number" ? value !== 0 : Boolean(value);
}
function records(source) {
  if (typeof source === "string") return parse2(source);
  if (Array.isArray(source)) return source;
  if (isObject(source)) return [source];
  throw new TypeError(`expected records, a record, or JSON text, found ${source === null ? "null" : typeof source}`);
}
function parse2(content) {
  try {
    const loaded = JSON.parse(content);
    return Array.isArray(loaded) ? loaded : [loaded];
  } catch {
    return content.split(/\r?\n/).flatMap((line) => {
      try {
        return line.trim() ? [JSON.parse(line)] : [];
      } catch {
        return [];
      }
    });
  }
}
function literal(value) {
  const found = text(value)?.trim();
  if (!found) return null;
  return found.startsWith("$") ? `./${found}` : found;
}
function text(value) {
  if (typeof value === "string") return value;
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Number.isInteger(value) ? BigInt(value).toString() : String(value);
}
function seconds(value, perSecond = NANOSECONDS) {
  if (value === void 0 || value === null || value === "" || typeof value === "boolean") return null;
  let parsed = NaN;
  if (typeof value === "number" || typeof value === "string" && /^\d+(\.\d+)?$/.test(value)) parsed = Number(value) / perSecond;
  else if (typeof value === "string") parsed = moment(value);
  return parsed >= EARLIEST && parsed <= LATEST ? parsed : null;
}
function instant(value) {
  if (typeof value !== "number") return seconds(value, SECONDS);
  const magnitude = Math.abs(value);
  const scale = magnitude < 1e11 ? SECONDS : magnitude < 1e14 ? MILLISECONDS : magnitude < 1e17 ? MICROSECONDS : NANOSECONDS;
  return seconds(value, scale);
}
function moment(value) {
  const found = ISO.exec(value.trim());
  if (!found) return NaN;
  const [year, month, day, hour, minute, second] = [1, 2, 3, 4, 5, 6].map((index) => Number(found[index] ?? 0));
  const date = /* @__PURE__ */ new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);
  const valid = year >= 1 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  if (!valid || hour > 23 || minute > 59 || second > 59) return NaN;
  const micros = Number((found[7] ?? "").padEnd(6, "0").slice(0, 6));
  return (date.getTime() * 1e3 + micros) / 1e6 - offset(found[8]);
}
function offset(zone) {
  if (!zone || zone.toUpperCase() === "Z") return 0;
  const digits = zone.slice(1).replace(":", "");
  const [hours, minutes] = [Number(digits.slice(0, 2)), Number(digits.slice(2))];
  if (hours > 23 || minutes > 59) return NaN;
  return (zone.startsWith("-") ? -1 : 1) * (hours * 3600 + minutes * 60);
}

// src/standards/conventions.ts
var CONVENTIONS = conventions_default;
var MESSAGES = CONVENTIONS.messages;
var COMMANDS = CONVENTIONS.commands;
var OPENHANDS = CONVENTIONS.trajectories.openhands;
var OPERATIONS = new Set(CONVENTIONS.rules.flatMap((rule) => Object.keys(rule.values)));
var VOCABULARY = new Map(
  [...CONVENTIONS.rules.map((rule) => rule.values), ...Object.values(CONVENTIONS.spans)].flatMap(
    (table) => Object.entries(table).map(([key2, value]) => [key2.toLowerCase(), value])
  )
);

// src/standards/commands.ts
var [SHELLS, SETUP, WRAPPERS, PROGRAMS] = [COMMANDS.shells, COMMANDS.setup, COMMANDS.wrappers, COMMANDS.programs].map((names2) => new Set(names2));
var QUOTED = /"[^"]*"|'[^']*'/g;
var SEPARATOR = /&&|\|\||[;\n|]/;
var ASSIGNMENT = /^\w+=/;
var OPTION = /^[-\d]/;
var HARMLESS = /^(-m|-q|-y|--yes)$/;
var PROGRAM = /^[A-Za-z][\w.+-]*$/;
var SUBCOMMAND = /^[A-Za-z][\w:-]*$/;
var RUNS = "run";
var isShell = (tool) => tool !== null && SHELLS.has(tool.toLowerCase());
function commandOf(input) {
  const text2 = isObject(input) ? written(input) : null;
  if (!text2) return null;
  const found = text2.replace(QUOTED, '""').split(SEPARATOR).flatMap((part) => invoked(part) ?? []);
  return found.find((command) => !SETUP.has(command.toLowerCase())) ?? found[0] ?? null;
}
function written(input) {
  const command = COMMANDS.fields.map((field) => input[field]).find((value) => typeof value === "string" || Array.isArray(value));
  if (!Array.isArray(command)) return command ?? null;
  const isWrapped = SHELLS.has(nameOf(String(command[0]))) && String(command[1]).startsWith("-");
  return isWrapped ? String(command[command.length - 1]) : command.join(" ");
}
var nameOf = (path) => path.split("/").at(-1) ?? path;
var after = (words, skipped) => {
  const start2 = words.findIndex((word) => !skipped.test(word));
  return start2 < 0 ? [] : words.slice(start2);
};
function invoked(part) {
  let words = after(part.replace(/^[\s({]+|[\s)}]+$/g, "").split(/\s+/), ASSIGNMENT);
  while (WRAPPERS.has(words[0])) words = after(after(words.slice(1), OPTION), ASSIGNMENT);
  const [path = "", ...rest] = words;
  const program = nameOf(path);
  if (!PROGRAM.test(program)) return null;
  if (!PROGRAMS.has(program)) return program;
  const [subcommand = "", script = ""] = after(rest, HARMLESS);
  if (!SUBCOMMAND.test(subcommand)) return program;
  return [program, subcommand, ...subcommand === RUNS && SUBCOMMAND.test(script) ? [script] : []].join(" ");
}

// grammar/work.json
var work_default = {
  tools: {
    aside: ["todo", "taskcreate", "taskupdate", "tasklist", "taskget", "toolsearch"],
    run: ["task", "skill", "ask", "plan", "bash", "shell", "powershell", "pwsh", "terminal", "exec", "execute", "run", "python", "ipython"],
    change: ["edit", "write", "multiedit", "patch", "create", "update", "insert", "replace", "delete", "remove", "rename", "move"],
    look: ["read", "grep", "glob", "ls", "list", "get", "search", "fetch", "find", "view", "open", "query", "browse", "retrieve"]
  },
  looks: ["cat", "cd", "du", "fd", "find", "grep", "head", "jq", "less", "ls", "pwd", "rg", "stat", "tail", "tree", "wc", "which", "Get-ChildItem", "Get-Content", "Select-String", "git blame", "git diff", "git log", "git show", "git status"]
};

// src/text/work.ts
var COLUMNS = ["look", "change", "run"];
var TOOLS = new Map(["aside", ...COLUMNS].flatMap((kind) => work_default.tools[kind].map((word) => [word, kind])));
var LOOKS = new Set(work_default.looks);
var WORD = /[A-Z]?[a-z]+|[A-Z]+(?![a-z])/g;
function kindOf({ actor, name, resource, failed }) {
  if (actor === "human" || actor === "agent") return actor;
  if (actor === "model") return failed ? "run" : "answer";
  if (isShell(name)) return resource && LOOKS.has(resource) ? "look" : "run";
  const known = [name ?? "", ...name?.match(WORD) ?? []].map((word) => TOOLS.get(word.toLowerCase()));
  const kind = known.find(Boolean) ?? "run";
  return failed && kind === "aside" ? "run" : kind;
}
function work(run2) {
  const all = [];
  let prompt = 0;
  const visit = (node, depth, group, broken3) => {
    const isStep = node.t === "step";
    if (isStep) {
      const tried = `${node.actor}.${node.name}@${node.resource}`;
      if (node.actor === "human" && !depth) prompt += 1;
      all.push({ step: node, kind: kindOf(node), prompt, isFix: !node.failed && broken3.delete(tried), depth, group, steps: [all.length] });
      if (node.failed) broken3.add(tried);
    }
    const within = isStep ? null : group ?? (node.t === "par" ? node : null);
    const failures2 = isStep ? /* @__PURE__ */ new Set() : broken3;
    for (const child of children(node)) visit(child, isStep ? depth + 1 : depth, within, failures2);
  };
  visit(run2, 0, null, /* @__PURE__ */ new Set());
  return all.flatMap((each, index) => {
    if (leadsToCall(each, all[index + 1])) return [];
    const before = all[index - 1];
    return [before && leadsToCall(before, each) ? { ...each, steps: [...before.steps, ...each.steps] } : each];
  });
}
var leadsToCall = ({ kind, depth }, next) => kind === "answer" && next?.depth === depth && next.step.actor !== "model" && next.step.actor !== "human";
var isColumn = (kind) => COLUMNS.some((column) => column === kind);
var fileName = (resource) => resource.replace(/^.*\/(?=[^/])/, "");
var called = ({ actor, name, resource }) => resource ? fileName(resource) : name ?? actor;
var spoken = ({ actor, name, resource }) => [name ?? actor, ...resource ? [fileName(resource)] : []].join(" ");

// src/text/names.ts
var SEPARATOR2 = span(", ", "muted");
function names(done, columns, hits = /* @__PURE__ */ new Set()) {
  const isHit = ({ steps: steps2 }) => steps2.some((step2) => hits.has(step2));
  const all = tallied(done).sort((a, b) => Number(isHit(b)) - Number(isHit(a)));
  const line = [];
  for (const [index, each] of all.entries()) {
    const left = all.slice(index + 1);
    const signs = signsOf(each);
    const room = columns - width(line) - width(signs) - (left.length ? width(more(left)) : 0);
    const name = { ...span(each.name, each.failed && !each.isFixed ? "fail" : each.kind), steps: each.steps };
    if (index && width([SEPARATOR2, name]) > room) return [...line, ...more(all.slice(index))];
    line.push(...index ? [SEPARATOR2, name] : clipped([name], Math.max(1, room)), ...signs);
  }
  return line;
}
var answered = (done) => done.some(({ kind }) => kind === "answer") && !done.some(({ kind }) => isColumn(kind)) ? [span("answered", "muted")] : [];
var more = (left) => [{ ...span(`, +${left.length}`, "muted"), steps: left.flatMap(({ steps: steps2 }) => steps2) }];
function tallied(done) {
  const found = /* @__PURE__ */ new Map();
  for (const { step: step2, steps: steps2, kind, isFix } of done) {
    if (!isColumn(kind)) continue;
    const key2 = `${kind} ${step2.resource ?? step2.name}`;
    const known = found.get(key2);
    found.set(key2, {
      name: called(step2),
      kind,
      steps: [...known?.steps ?? [], ...steps2],
      count: (known?.count ?? 0) + 1,
      failed: (known?.failed ?? 0) + Number(Boolean(step2.failed)),
      isFixed: !step2.failed && (isFix || Boolean(known?.isFixed)),
      isFile: Boolean(step2.resource) && !isShell(step2.name)
    });
  }
  return [...found.values()].sort(
    (a, b) => Number(b.failed > 0) - Number(a.failed > 0) || COLUMNS.indexOf(a.kind) - COLUMNS.indexOf(b.kind) || Number(b.isFile) - Number(a.isFile) || b.count - a.count
  );
}
function signsOf({ count, failed, isFixed }) {
  return [
    ...count > 1 && !failed ? [span(` ${count}`, "muted")] : [],
    ...failed ? [span(` \u2717${failed > 1 ? failed : ""}`, "fail")] : [],
    ...isFixed ? [span(" \u2713", "good")] : []
  ];
}

// src/text/graph.ts
var TITLES = { look: "looked at", change: "changed", run: "ran" };
var HEAD = { least: 6, most: 20, share: 1 / 3 };
var GAP2 = 2;
var RAIL = "\u2502 ";
function graph(run2, columns, hits) {
  const all = work(run2);
  const rows = lane(all, "");
  const longest = Math.max(HEAD.least, ...rows.map(({ head: head2 }) => width(head2) + GAP2));
  const wide = Math.min(longest, HEAD.most, Math.floor(columns * HEAD.share));
  const each = Math.floor((columns - wide) / COLUMNS.length);
  const table = (head2, cells) => [...cell(head2, wide), ...cells.flatMap((line) => cell(line, each))];
  const count = (column) => all.filter(({ kind }) => kind === column).length.toLocaleString("en-US");
  return {
    heading: table(
      [],
      COLUMNS.map((column) => [span(TITLES[column], column), span(` ${count(column)}`, "muted")])
    ),
    rows: rows.map(({ head: head2, done }) => {
      const cells = COLUMNS.map(
        (column) => names(
          done.filter(({ kind }) => kind === column),
          each - GAP2,
          hits
        )
      );
      const asides = done.filter(({ kind }) => !isColumn(kind)).flatMap(({ steps: steps2 }) => steps2);
      const own = head2.map((part, index) => index === head2.length - 1 ? { ...part, steps: [...part.steps ?? [], ...asides] } : part);
      return table(own, [[...cells[0], ...answered(done)], ...cells.slice(1)]);
    })
  };
}
function cell(line, columns) {
  const own = clipped(line, columns - 1);
  return [...own, span(" ".repeat(columns - width(own)))];
}
function lane(all, indent, head2) {
  const rows = head2 ? [{ head: head2, done: [] }] : [];
  let isOpen = rows.length > 0;
  units(all).forEach((unit, index, found) => {
    const { each, isBranch } = unit;
    if (isBranch) rows.push(...branch(unit, indent, isTogether(found[index - 1], unit), isTogether(unit, found[index + 1])));
    else if (each.kind === "human") rows.push({ head: prompted(each, indent), done: [] });
    else {
      if (!isOpen || startsRound(each, rows[rows.length - 1])) rows.push({ head: [span(indent + RAIL, "muted")], done: [] });
      rows[rows.length - 1].done.push(each);
    }
    isOpen = !isBranch;
  });
  return rows;
}
var prompted = ({ prompt, depth, steps: steps2 }, indent) => [span(indent, "muted"), { ...span(depth ? "\u276F" : `\u276F ${prompt}`, "human"), steps: steps2 }];
var startsRound = ({ kind }, { done }) => kind === "change" && done.some((earlier) => earlier.kind === "run");
function units(all) {
  const found = [];
  for (const each of all) {
    const last = found.at(-1);
    if (last && each.depth > last.each.depth) {
      last.body.push(each);
      last.isBranch = true;
    } else found.push({ each, body: [], isBranch: each.kind === "agent" });
  }
  return found;
}
var isTogether = (one, other2) => Boolean(one?.isBranch && other2?.isBranch && one.each.group && one.each.group === other2.each.group);
function branch({ each, body }, indent, isJoined, isFollowed) {
  const fork = isJoined ? isFollowed ? "\u2502\u251C " : "\u2502\u2570 " : isFollowed ? "\u251C\u252C " : "\u251C\u2500 ";
  const { name, actor, failed } = each.step;
  const head2 = [span(indent + fork, "muted"), { ...span(`${failed ? "\u2717 " : ""}${name ?? actor}`, failed ? "fail" : "agent"), steps: each.steps }];
  return lane(body, indent + (isFollowed ? "\u2502\u2502 " : "\u2502  "), head2);
}

// src/text/layout.ts
var INDENT = 2;
var HANG = 3;
var OPENS_TURN = /* @__PURE__ */ new Set(["model", "human"]);
function layout(run2, columns = Infinity, isFolding = true) {
  const lines = [[]];
  const open = (indent) => void lines.push(indent ? [span(" ".repeat(indent))] : []);
  const put = (indent, text2, tone = "muted", steps2) => {
    const line = lines[lines.length - 1];
    if (width(line) > indent + HANG && width(line) + text2.trimEnd().length > columns) open(indent + HANG);
    lines[lines.length - 1].push({ text: text2, tone, ...steps2 ? { steps: steps2 } : {} });
  };
  const folded = (units2, at) => grouped(units2, at, isFolding);
  const process = (node, at, indent) => {
    if (node.t === "par") return parallel2(folded(node.items.map(alone), at), indent);
    folded(turns(node.t === "seq" ? node.items : [node]), at).forEach((turn, index) => {
      if (index) {
        open(indent);
        put(indent, "-> ");
      }
      repeated(turn, "{}", indent);
    });
  };
  const parallel2 = (branches, indent) => branches.forEach((branch2, index) => {
    if (index) put(indent, " || ");
    repeated(branch2, "[]", indent);
  });
  const repeated = ({ items, count, at }, [before, after2], indent) => {
    const isGrouped = count > 1 && (items.length > 1 || items[0].t === "par" && folded(items[0].items.map(alone), at).length === 1);
    if (isGrouped) put(indent, "(");
    chain(items, at, indent);
    if (isGrouped) put(indent, ")");
    if (count > 1) put(indent, `${before}${count}${after2}`);
  };
  const chain = (items, at, indent) => placed(items, 0).forEach(([item, offset2], index) => {
    if (index) put(indent, " -> ");
    term(item, shifted(at, offset2), indent);
  });
  const term = (node, at, indent) => {
    if (node.t === "step") return step2(node, at, indent);
    if (node.t !== "par" && node.t !== "seq") return put(indent, print(node));
    const branches = node.t === "par" ? folded(node.items.map(alone), at) : [];
    const isGrouped = branches.length !== 1;
    if (isGrouped) put(indent, "(");
    if (node.t === "seq") chain(node.items, at, indent);
    parallel2(branches, indent);
    if (isGrouped) put(indent, ")");
  };
  const step2 = (node, at, indent) => {
    const tone = node.failed ? "fail" : node.actor;
    const shown2 = label(node).length > columns - indent - HANG ? shortened(node) : node;
    if (!node.body) return put(indent, label(shown2), tone, at);
    put(indent, `${label({ ...shown2, failed: false })}{`, tone, at);
    open(indent + INDENT);
    process(node.body, shifted(at, 1), indent + INDENT);
    open(indent);
    put(indent, node.failed ? "}!" : "}", tone);
  };
  process(run2, [0], 0);
  return lines;
}
var alone = (node) => [node];
var shortened = (node) => ({ ...node, resource: node.resource && node.resource.replace(/^.*\/(?=[^/])/, "\u2026/") });
var shifted = (at, by) => at.map((position) => position + by);
var opensTurn = (item) => item.t === "step" && OPENS_TURN.has(item.actor);
function turns(items) {
  if (items.every((item) => item.t === "step" && !OPENS_TURN.has(item.actor))) return items.map(alone);
  const found = [];
  for (const item of items) {
    if (!found.length || opensTurn(item)) found.push([item]);
    else found[found.length - 1].push(item);
  }
  return found;
}
function grouped(units2, at, isFolding) {
  const found = [];
  let offset2 = 0;
  for (const items of units2) {
    const key2 = items.map(print).join(" -> ");
    const last = found[found.length - 1];
    if (isFolding && last?.key === key2) {
      last.count += 1;
      last.at.push(...shifted(at, offset2));
    } else found.push({ key: key2, items, count: 1, at: shifted(at, offset2) });
    offset2 += items.reduce((total, item) => total + stepCount(item), 0);
  }
  return found;
}

// grammar/patterns.json
var patterns_default = {
  recovery: "every tool.$x@$f! before tool.$x@$f~! & every tool.$x! before tool.$x~!",
  problems: [
    {
      name: "two agents change one file at once",
      policy: "no tool.Edit@$f with tool.Edit@$f & no tool.Edit@$f with tool.Write@$f & no tool.Write@$f with tool.Write@$f",
      together: true,
      advice: "Give each agent its own files or its own git worktree, or let agentwatch guard ask before the second edit."
    },
    {
      name: "repeats what just failed",
      policy: "no tool.$x@$f! -> model -> tool.$x@$f!",
      together: false,
      advice: "Write down in CLAUDE.md or AGENTS.md how to run this here, so the agent does not have to guess."
    },
    {
      name: "fails three times in a row",
      policy: "no (tool! -> model){3,}",
      together: false,
      advice: "Open the run at the first failure. The agent is often missing one fact about your project."
    }
  ]
};

// src/grammar/fold.ts
function fold(node) {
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
function tandem(items) {
  const keys = items.map(print);
  const folded = [];
  let start2 = 0;
  while (start2 < items.length) {
    const [period, times] = longestRun(keys, start2);
    folded.push(times === 1 ? items[start2] : repeat(fold(sequence(items.slice(start2, start2 + period))), times, times));
    start2 += period * times;
  }
  return folded;
}
function longestRun(keys, start2) {
  let best = [1, 1];
  const rest = keys.length - start2;
  for (let period = 1; period <= rest / 2 && best[0] * best[1] < rest; period += 1) {
    let times = 1;
    while ((times + 1) * period <= rest && repeats(keys, start2, start2 + times * period, period)) times += 1;
    if (times > 1 && period * times > best[0] * best[1]) best = [period, times];
  }
  return best;
}
function repeats(keys, from, to, length) {
  for (let k = 0; k < length; k += 1) if (keys[from + k] !== keys[to + k]) return false;
  return true;
}
function collapse(branches) {
  const groups = /* @__PURE__ */ new Map();
  for (const branch2 of branches) append(groups, print(branch2), branch2);
  return parallel([...groups.values()].map((group) => group.length === 1 ? group[0] : repeat(group[0], group.length, group.length, true)));
}

// src/grammar/match.ts
var NOTHING = [];
var UNBOUND = "\0";
var product = (choices) => choices.reduce((combined, options) => combined.flatMap((pools) => options.map((option) => [...pools, ...option])), [[]]);
var asNode = (expression) => typeof expression === "string" ? parse(expression) : expression;
var KEYS = ["name", "resource"];
var keysOf = (step2) => KEYS.filter((key2) => isVariable(step2[key2]));
var occurrences = (nodes) => nodes.flatMap((node) => steps(node).map(([step2]) => step2)).filter((step2) => keysOf(step2).length);
var variables = (nodes) => [...new Set(occurrences(nodes).flatMap((step2) => keysOf(step2).map((key2) => step2[key2])))].sort();
var loosened = (pattern) => ({
  ...pattern,
  negated: false,
  body: null,
  name: isVariable(pattern.name) ? null : pattern.name,
  resource: isVariable(pattern.resource) ? null : pattern.resource
});
function domain(name, nodes, run2) {
  const found = /* @__PURE__ */ new Set([UNBOUND]);
  for (const pattern of occurrences(nodes)) {
    const test = tester(loosened(pattern));
    for (const key2 of keysOf(pattern).filter((each) => pattern[each] === name)) {
      for (const [step2] of steps(run2)) if (step2[key2] !== null && test(step2)) found.add(step2[key2]);
    }
  }
  return [...found];
}
function required(node) {
  switch (node.t) {
    case "step":
      return [...node.negated ? [] : [node], ...node.body ? required(node.body) : []];
    case "seq":
    case "par":
      return node.items.flatMap(required);
    case "repeat":
      return node.lo > 0 ? required(node.node) : [];
    default:
      return [];
  }
}
function tuples(pattern, names2, run2) {
  const test = tester(loosened(pattern));
  const keys = keysOf(pattern).filter((key2) => names2.includes(pattern[key2]));
  const found = /* @__PURE__ */ new Map();
  for (const [step2] of steps(run2)) {
    if (!test(step2)) continue;
    const binding = /* @__PURE__ */ new Map();
    let consistent = true;
    for (const key2 of keys) {
      const [name, value] = [pattern[key2], step2[key2]];
      if (value === null || binding.has(name) && binding.get(name) !== value) consistent = false;
      else binding.set(name, value);
    }
    if (consistent) found.set(JSON.stringify([...binding]), binding);
  }
  return [...found.values()];
}
var compatible = (binding, other2) => [...other2].every(([name, value]) => (binding.get(name) ?? value) === value);
function assignments(names2, nodes, run2) {
  return names2.reduce(
    (found, name) => {
      const options = domain(name, nodes, run2);
      return found.flatMap((binding) => options.map((value) => new Map([...binding, [name, value]])));
    },
    [/* @__PURE__ */ new Map()]
  );
}
function bindings(names2, nodes, run2) {
  let found = [/* @__PURE__ */ new Map()];
  for (const pattern of nodes.flatMap(required).filter((step2) => keysOf(step2).some((key2) => names2.includes(step2[key2])))) {
    const options = tuples(pattern, names2, run2);
    found = found.flatMap((binding) => options.filter((option) => compatible(binding, option)).map((option) => new Map([...binding, ...option])));
  }
  const rest = assignments(
    names2.filter((name) => !found.some((binding) => binding.has(name))),
    nodes,
    run2
  );
  return found.flatMap((binding) => rest.map((more2) => new Map([...binding, ...more2])));
}
function bind(node, binding) {
  if (!binding.size) return node;
  switch (node.t) {
    case "step":
      return bindStep(node, binding);
    case "repeat":
      return { ...node, node: bind(node.node, binding) };
    case "gap":
      return node;
    default:
      return { ...node, items: node.items.map((item) => bind(item, binding)) };
  }
}
function bindStep(node, binding) {
  const resolve = (value) => isVariable(value) ? binding.get(value) ?? value : value;
  return { ...node, name: resolve(node.name), resource: resolve(node.resource), body: node.body && bind(node.body, binding) };
}
var bound2 = (spec, run2) => bindings(variables([spec]), [spec], run2).map((binding) => bind(spec, binding));
var assigned = (spec, run2) => assignments(variables([spec]), [spec], run2).map((binding) => bind(spec, binding));
var joins = (node) => node.t === "seq" || (node.t === "repeat" || node.t === "alt") && children(node).some(joins);
function find(run2, query) {
  const ground2 = trace(run2);
  const isQuery = joins(asNode(query));
  const lists = [...new Matcher().sequences(ground2, 0)];
  const reach = lists.map(({ items }) => items.map((_, start2) => start2));
  for (const pattern of bound2(asNode(query), ground2)) {
    const matcher = new Matcher(isQuery);
    lists.forEach(
      ({ items }, k) => items.forEach((_, start2) => matcher.ends(pattern, items, start2).forEach((end) => reach[k][start2] = Math.max(reach[k][start2], end)))
    );
  }
  const hits = [];
  for (const [k, { items, at }] of lists.entries()) {
    let start2 = 0;
    while (start2 < items.length) {
      const end = reach[k][start2];
      if (end === start2) {
        start2 += 1;
        continue;
      }
      const matched = sequence(items.slice(start2, end));
      hits.push({ text: print(fold(matched)), steps: Array.from({ length: stepCount(matched) }, (_, offset2) => at[start2] + offset2) });
      start2 = end;
    }
  }
  return hits;
}
function deviation(run2, spec, partial) {
  const items = run2.t === "seq" ? run2.items : [run2];
  let longest = -1;
  for (const each of assigned(spec, run2)) {
    const matcher = new Matcher();
    if (!partial && matcher.full(each, run2)) return null;
    if (matcher.viable(each, items, 0)) {
      if (partial) return null;
      longest = items.length;
      continue;
    }
    let [allowed, refused] = [0, items.length];
    while (refused - allowed > 1) {
      const middle = allowed + refused >> 1;
      if (new Matcher().viable(each, items.slice(0, middle), 0)) allowed = middle;
      else refused = middle;
    }
    longest = Math.max(longest, allowed);
  }
  if (longest >= items.length) return [];
  const from = placed(items, 0)[longest][1];
  return Array.from({ length: stepCount(items[longest]) }, (_, offset2) => from + offset2);
}
var Matcher = class {
  constructor(isQuery = false) {
    this.isQuery = isQuery;
  }
  ids = /* @__PURE__ */ new Map();
  lists = /* @__PURE__ */ new WeakMap();
  memo = /* @__PURE__ */ new Map();
  open = /* @__PURE__ */ new Map();
  spreading = /* @__PURE__ */ new WeakMap();
  items(node) {
    return remember(this.lists, node, () => node.t === "seq" ? node.items : [node]);
  }
  *sequences(node, base) {
    const items = this.items(node);
    const at = placed(items, base).map(([, start2]) => start2);
    yield { items, at };
    for (const [k, item] of items.entries()) {
      if (item.t === "step" && item.body) yield* this.sequences(item.body, at[k] + 1);
      if (item.t !== "par") continue;
      let start2 = at[k];
      for (const branch2 of item.items) {
        yield* this.sequences(branch2, start2);
        start2 += stepCount(branch2);
      }
    }
  }
  full(spec, node) {
    const items = this.items(node);
    return this.ends(spec, items, 0).has(items.length);
  }
  ends(spec, items, start2) {
    return remember(this.memo, `${this.id(spec)}:${this.id(items)}:${start2}`, () => this.compute(spec, items, start2));
  }
  viable(spec, items, start2) {
    return remember(this.open, `${this.id(spec)}:${this.id(items)}:${start2}`, () => this.prefix(spec, items, start2));
  }
  id(value) {
    return remember(this.ids, value, () => this.ids.size);
  }
  compute(spec, items, start2) {
    const here = start2 < items.length ? items[start2] : null;
    switch (spec.t) {
      case "step":
        return new Set(here && this.touches(spec, here) ? [start2 + 1] : []);
      case "gap":
        return new Set(Array.from({ length: items.length - start2 + 1 }, (_, k) => start2 + k));
      case "seq": {
        let positions = /* @__PURE__ */ new Set([start2]);
        for (const item of spec.items) positions = new Set([...positions].flatMap((position) => [...this.ends(item, items, position)]));
        return positions;
      }
      case "alt":
        return new Set(spec.items.flatMap((option) => [...this.ends(option, items, start2)]));
      case "repeat":
        return spec.parallel ? this.copies(spec, items, start2) : this.repeat(spec, items, start2);
      case "par":
        return this.branches(spec, items, start2);
    }
  }
  prefix(spec, items, start2) {
    if (start2 >= items.length) return true;
    const last = start2 + 1 === items.length;
    switch (spec.t) {
      case "step":
        return last && this.ends(spec, items, start2).has(start2 + 1);
      case "gap":
        return true;
      case "seq": {
        let positions = /* @__PURE__ */ new Set([start2]);
        for (const item of spec.items) {
          if ([...positions].some((position) => this.viable(item, items, position))) return true;
          positions = new Set([...positions].flatMap((position) => [...this.ends(item, items, position)]));
        }
        return positions.has(items.length);
      }
      case "alt":
        return spec.items.some((option) => this.viable(option, items, start2));
      case "repeat":
        return spec.parallel ? this.openCopies(spec, items, start2, last) : this.openRounds(spec, items, start2);
      case "par":
        return spec.items.some((item, k) => this.alone(spec.items, k) && this.viable(item, items, start2)) || last && this.spread(spec, items[start2]);
    }
  }
  openRounds(spec, items, start2) {
    const seen = /* @__PURE__ */ new Set([start2]);
    let frontier = [start2];
    for (let rounds = 0; frontier.length; rounds += 1) {
      if (frontier.includes(items.length)) return true;
      if (spec.hi !== null && rounds >= spec.hi) return false;
      if (frontier.some((position) => this.viable(spec.node, items, position))) return true;
      frontier = [...new Set(frontier.flatMap((position) => [...this.ends(spec.node, items, position)]))].filter((end) => !seen.has(end));
      frontier.forEach((end) => seen.add(end));
    }
    return false;
  }
  openCopies(spec, items, start2, last) {
    const single = spec.hi !== 0 && (spec.lo <= 1 || this.nullable(spec.node)) && this.viable(spec.node, items, start2);
    return single || last && this.spread(spec, items[start2]);
  }
  repeat(spec, items, start2) {
    const reached = new Set(spec.lo === 0 ? [start2] : []);
    let frontier = /* @__PURE__ */ new Set([start2]);
    const limit = spec.hi ?? items.length - start2 + spec.lo + 1;
    for (let rounds = 1; rounds <= limit; rounds += 1) {
      frontier = new Set([...frontier].flatMap((position) => [...this.ends(spec.node, items, position)]));
      if (!frontier.size || rounds > spec.lo && [...frontier].every((end) => reached.has(end))) break;
      if (rounds >= spec.lo) frontier.forEach((end) => reached.add(end));
    }
    return reached;
  }
  copies(spec, items, start2) {
    const empty = this.nullable(spec.node);
    const ends = new Set(spec.lo === 0 || empty ? [start2] : []);
    if (spec.hi !== 0 && (spec.lo <= 1 || empty)) this.ends(spec.node, items, start2).forEach((end) => ends.add(end));
    if (this.spread(spec, items[start2])) ends.add(start2 + 1);
    return ends;
  }
  branches(spec, items, start2) {
    const ends = new Set(spec.items.every((item) => this.nullable(item)) ? [start2] : []);
    spec.items.forEach((item, k) => {
      if (this.alone(spec.items, k)) this.ends(item, items, start2).forEach((end) => ends.add(end));
    });
    if (this.spread(spec, items[start2])) ends.add(start2 + 1);
    return ends;
  }
  spread(spec, here) {
    if (here?.t !== "par") return false;
    return this.layouts(spec, here.items.length).some((pools) => this.assign(pools, here.items));
  }
  nullable(spec) {
    return this.ends(spec, NOTHING, 0).has(0);
  }
  alone(items, k) {
    return items.every((other2, j) => j === k || this.nullable(other2));
  }
  spreads(spec) {
    return remember(this.spreading, spec, () => {
      switch (spec.t) {
        case "step":
          return false;
        case "par":
        case "gap":
          return true;
        case "alt":
          return spec.items.some((option) => this.spreads(option));
        case "seq":
          return spec.items.some((item, k) => this.spreads(item) && this.alone(spec.items, k));
        case "repeat":
          if (spec.hi === 0) return false;
          if (spec.parallel) return spec.hi === null || spec.hi > 1 || this.spreads(spec.node);
          return this.spreads(spec.node) && (spec.lo <= 1 || this.nullable(spec.node));
      }
    });
  }
  layouts(spec, n) {
    const single = [[{ node: spec, lo: 1, hi: 1 }]];
    if (!this.spreads(spec)) return single;
    switch (spec.t) {
      case "gap":
        return [[{ node: spec, lo: 0, hi: null }]];
      case "par":
        return product(spec.items.map((item) => this.layouts(item, n)));
      case "alt":
        return spec.items.flatMap((option) => this.layouts(option, n));
      case "seq":
        return [...single, ...spec.items.flatMap((item, k) => this.alone(spec.items, k) ? this.layouts(item, n) : [])];
      case "repeat":
        return spec.parallel ? this.scaled(spec, n) : [...single, ...this.layouts(spec.node, n)];
      default:
        return single;
    }
  }
  scaled(spec, n) {
    if (!this.spreads(spec.node)) return [[{ node: spec.node, lo: spec.lo, hi: spec.hi }]];
    const options = this.layouts(spec.node, n);
    const least = this.nullable(spec.node) ? 0 : spec.lo;
    const most = Math.min(spec.hi ?? n, n);
    const found = /* @__PURE__ */ new Map();
    let reached = /* @__PURE__ */ new Map([["", []]]);
    for (let copies2 = 0; copies2 <= most && reached.size; copies2 += 1) {
      if (copies2 >= least) reached.forEach((pools, key2) => found.set(key2, pools));
      const next = /* @__PURE__ */ new Map();
      for (const pools of reached.values()) {
        for (const option of options) {
          const merged = this.merge([...pools, ...option], n);
          if (merged) next.set(this.key(merged), merged);
        }
      }
      reached = next;
    }
    return [...found.values()];
  }
  merge(pools, n) {
    const merged = /* @__PURE__ */ new Map();
    for (const { node, lo, hi } of pools) {
      const held = merged.get(node) ?? { node, lo: 0, hi: 0 };
      merged.set(node, { node, lo: held.lo + lo, hi: Math.min((held.hi ?? 0) + (hi ?? n), n) });
    }
    const least = [...merged.values()].reduce((total, pool) => total + (this.nullable(pool.node) ? 0 : pool.lo), 0);
    return least > n ? null : [...merged.values()];
  }
  key(pools) {
    return pools.map(({ node, lo, hi }) => `${this.id(node)}:${lo}:${hi}`).sort().join(" ");
  }
  assign(pools, branches) {
    const lows = pools.map((pool) => this.nullable(pool.node) ? 0 : pool.lo);
    const highs = pools.map((pool) => Math.min(pool.hi ?? branches.length, branches.length));
    const fits2 = branches.map((branch2) => pools.flatMap((pool, k) => this.full(pool.node, branch2) ? [k] : []));
    const owner = branches.map(() => null);
    const taken = pools.map(() => 0);
    const seat = (branch2, caps, seen) => {
      for (const pool of fits2[branch2]) {
        if (seen.has(pool)) continue;
        seen.add(pool);
        if (taken[pool] < caps[pool] || owner.some((held, other2) => held === pool && seat(other2, caps, seen))) {
          const previous = owner[branch2];
          if (previous !== null) taken[previous] -= 1;
          owner[branch2] = pool;
          taken[pool] += 1;
          return true;
        }
      }
      return false;
    };
    branches.forEach((_, branch2) => seat(branch2, lows, /* @__PURE__ */ new Set()));
    if (taken.some((count, k) => count < lows[k])) return false;
    return branches.every((_, branch2) => owner[branch2] !== null || seat(branch2, highs, /* @__PURE__ */ new Set()));
  }
  touches(spec, node) {
    if (node.t === "step") return this.step(spec, node);
    if (!this.isQuery || node.t !== "par") return false;
    const own = node.items.flatMap((branch2) => this.items(branch2)).filter((item) => item.t === "step");
    return spec.negated ? own.every((item) => this.step(spec, item)) : own.some((item) => this.step(spec, item));
  }
  step(spec, node) {
    const matched = (spec.actor === ANY || spec.actor === node.actor) && (spec.name === null || spec.name === node.name) && (spec.resource === null || spec.resource === node.resource) && (node.failed ? !spec.passed : !spec.failed) && (spec.sig === null || covers(spec.sig, node.sig)) && (spec.body === null || node.body !== null && this.full(spec.body, node.body));
    return matched !== spec.negated;
  }
};
function tester(spec) {
  const matcher = new Matcher();
  return (node) => matcher.step(spec, node);
}
var fits = (rep2, other2) => rep2.role === other2.role && (rep2.medium === null || rep2.medium === other2.medium) && (other2.many || !rep2.many);
var subset = (wanted, given) => wanted.every((rep2) => given.some((other2) => fits(rep2, other2)));
var covers = (spec, sig) => sig !== null && subset(spec.inputs, sig.inputs) && subset(spec.outputs, sig.outputs);

// src/grammar/order.ts
function related(run2, left, right2, order) {
  const found = /* @__PURE__ */ new Map();
  const first2 = (node, base) => {
    if (node.t === "step") return right2(node) ? base : node.body ? first2(node.body, base + 1) : null;
    if (node.t !== "seq" && node.t !== "par") return null;
    for (const [item, at] of placed(node.items, base)) {
      const hit = first2(item, at);
      if (hit !== null) return hit;
    }
    return null;
  };
  const earlier = (node, base, seen) => {
    if (node.t === "step") {
      if (left(node)) found.set(base, seen);
      if (node.body) earlier(node.body, base + 1, seen ?? (right2(node) ? base : null));
      return;
    }
    if (node.t !== "seq" && node.t !== "par") return;
    let carried = seen;
    for (const [item, at] of placed(node.items, base)) {
      earlier(item, at, node.t === "seq" ? carried : seen);
      if (node.t === "seq") carried = carried ?? first2(item, at);
    }
  };
  const later = (node, base, ahead) => {
    if (node.t === "step") {
      if (left(node)) found.set(base, (node.body ? first2(node.body, base + 1) : null) ?? ahead);
      if (node.body) later(node.body, base + 1, ahead);
      return;
    }
    if (node.t !== "seq" && node.t !== "par") return;
    let carried = ahead;
    for (const [item, at] of placed(node.items, base).reverse()) {
      later(item, at, node.t === "seq" ? carried : ahead);
      if (node.t === "seq") carried = first2(item, at) ?? carried;
    }
  };
  const beside = (node, base, alongside) => {
    if (node.t === "step") {
      if (left(node)) found.set(base, alongside);
      if (node.body) beside(node.body, base + 1, alongside);
      return;
    }
    if (node.t === "seq") placed(node.items, base).forEach(([item, at]) => beside(item, at, alongside));
    if (node.t !== "par") return;
    const branches = placed(node.items, base);
    const hits = branches.map(([item, at]) => first2(item, at));
    branches.forEach(([item, at], k) => beside(item, at, alongside ?? hits.find((hit, j) => j !== k && hit !== null) ?? null));
  };
  const walk = { after: earlier, before: later, with: beside }[order];
  walk(run2, 0, null);
  return found;
}

// src/grammar/check.ts
function check(run2, policy, { partial = false } = {}) {
  const ground2 = trace(run2);
  return (typeof policy === "string" ? parsePolicy(policy) : policy).flatMap((clause) => {
    const text2 = printClause(clause);
    return broken(ground2, clause, partial).map((positions) => ({ clause: text2, steps: positions }));
  });
}
function broken(run2, clause, partial) {
  switch (clause.t) {
    case "design": {
      const found = deviation(run2, clause.process, partial);
      return found ? [found] : [];
    }
    case "absent":
      return find(run2, clause.pattern).map((hit) => hit.steps);
    case "rule":
      if (partial && clause.every && clause.order !== "after") return [];
      return unique(ruled(run2, clause));
  }
}
function ruled(run2, clause) {
  const own = variables([clause.left]);
  const extra = variables([clause.right]).filter((name) => !own.includes(name));
  const more2 = bindings(extra, [clause.right], run2);
  return bindings(own, [clause.left], run2).flatMap((binding) => {
    const left = tester(bindStep(clause.left, binding));
    const rights = more2.map((each) => tester(bindStep(clause.right, new Map([...binding, ...each]))));
    const right2 = (step2) => rights.some((test) => test(step2));
    return [...related(run2, left, right2, clause.order)].flatMap(([position, witness]) => {
      if (clause.every) return witness === null ? [[position]] : [];
      return witness === null ? [] : [[position, witness].sort((a, b) => a - b)];
    });
  });
}
function unique(found) {
  const seen = /* @__PURE__ */ new Set();
  return found.filter((positions) => {
    const key2 = positions.join(",");
    return !seen.has(key2) && Boolean(seen.add(key2));
  }).sort((a, b) => a[0] - b[0] || (a[1] ?? -1) - (b[1] ?? -1));
}

// src/text/patterns.ts
var PATTERNS = patterns_default.problems;
var RECOVERY = parsePolicy(patterns_default.recovery);
function failures(run2) {
  const all = steps(run2).map(([step2]) => step2);
  if (!all.some((step2) => step2.failed && step2.actor === "tool")) return [];
  const left = new Set(check(run2, RECOVERY).flatMap((violation) => violation.steps));
  return all.flatMap((step2, position) => step2.failed && step2.actor === "tool" ? [{ step: step2, isRecovered: !left.has(position) }] : []);
}
function matches(run2, text2, options = {}) {
  const policy = parsePolicy(text2);
  const [only] = policy;
  if (policy.length === 1 && only.t === "design") return find(run2, only.process);
  return policy.flatMap((clause) => broken2(run2, clause, options));
}
function broken2(run2, clause, options = {}) {
  if (clause.t === "absent") return find(run2, clause.pattern);
  const all = steps(run2).map(([step2]) => step2);
  return check(run2, [clause], options).map(({ steps: positions }) => ({
    text: proof(
      clause,
      positions.map((position) => all[position])
    ),
    steps: positions
  }));
}
function proof(clause, witnesses) {
  if (!witnesses.length) return "ends before the design does";
  if (clause.t === "design") return `leaves the design at ${label(witnesses[0])}`;
  return witnesses.map(label).join(clause.t === "rule" && clause.order === "with" ? " || " : " -> ... -> ");
}

// src/standards/runs.ts
function run(id, { node, time }) {
  if (!isGround(node)) return null;
  return { id, process: print(node), time };
}

// src/text/together.ts
function together(runs2) {
  const files = /* @__PURE__ */ new Map();
  for (const shift of runs2.flatMap(shifts)) for (const file of new Set(shift.touches.map(({ step: step2 }) => step2.resource ?? ""))) append(files, file, shift);
  const meetings = /* @__PURE__ */ new Map();
  const numbers = /* @__PURE__ */ new Map();
  for (const [file, visitors] of files) {
    const shared = visitors.flatMap((shift) => visits(shift, file, visitors));
    const agents = new Set(shared.map(({ agent }) => agent));
    if (agents.size < 2) continue;
    const key2 = [...agents].map((agent) => remember(numbers, agent, () => numbers.size)).sort((a, b) => a - b);
    meetings.set(key2.join(), [...meetings.get(key2.join()) ?? [], ...shared]);
  }
  return [...meetings.values()].flatMap(met);
}
function shifts({ id, process, time }) {
  const found = [];
  const agents = [{ run: id, name: short(id), parent: null }];
  const working = [null];
  steps(trace(process)).forEach(([step2, depth], position) => {
    if (step2.body) [agents[depth + 1], working[depth + 1]] = [{ run: id, name: step2.name, parent: agents[depth] }, null];
    const at = time[position];
    if (step2.actor === "human") working[depth] = null;
    else if (at) {
      const shift = working[depth] ?? { agent: agents[depth], from: at[0], to: at[1], touches: [] };
      if (shift !== working[depth]) found.push(shift);
      shift.to = Math.max(shift.to, at[1]);
      if (step2.resource && !isShell(step2.name)) shift.touches.push({ step: step2, at });
      working[depth] = shift;
    }
  });
  return found;
}
var isWithin = (agent, ancestor) => agent !== null && (agent === ancestor || isWithin(agent.parent, ancestor));
function isUnaware({ agent, from }, at, other2) {
  if (other2.agent === agent || at < other2.from) return false;
  return (isWithin(other2.agent, agent) ? at : from) <= other2.to;
}
function visits(shift, file, visitors) {
  return shift.touches.filter(({ step: step2, at: [start2] }) => step2.resource === file && visitors.some((other2) => isUnaware(shift, start2, other2))).map((touch) => ({ ...touch, agent: shift.agent }));
}
function met(visited) {
  const agents = /* @__PURE__ */ new Map();
  for (const visit of [...visited].sort((a, b) => a.at[0] - b.at[0])) append(agents, visit.agent, visit);
  const runs2 = [...new Set([...agents.keys()].map((agent) => agent.run))].sort();
  const process = timedParallel(
    [...agents].map(([{ name }, own]) => {
      const span2 = [own[0].at[0], Math.max(...own.map(({ at }) => at[1]))];
      return timedStep("agent", { name }, span2, timedSequence(own.map(({ step: step2, at }) => timedStep(step2.actor, { ...step2, sig: null }, at))));
    })
  );
  const found = run(runs2.map(short).join(" + "), process);
  return found ? [{ runs: runs2, trace: found }] : [];
}

// src/text/scene.ts
var CLOCK = 6;
var BAR = 8;
var WIDE = 72;
var USUAL = 0.95;
var SCENES = /* @__PURE__ */ new WeakMap();
var scene = (subject, columns, query, form = "graph") => remember(
  remember(SCENES, subject, () => /* @__PURE__ */ new Map()),
  `${form} ${columns} ${query ?? ""}`,
  () => composed(subject, columns, query, form)
);
var NEARBY = 36e5;
var subjectOf = (earlier, run2, others) => earlier?.run === run2 && earlier.others.length === others.length && others.every((each, index) => each === earlier.others[index]) ? earlier : { run: run2, others };
function composed({ run: run2, others }, columns, query, form) {
  const process = trace(run2.process);
  const meetings = together([run2, ...others]).filter(({ runs: runs2 }) => runs2.includes(run2.id)).map(({ trace: met2 }) => ({ process: trace(met2.process), time: met2.time }));
  const meetingsOf = ({ policy }) => meetings.filter((meeting) => matches(meeting.process, policy).length);
  const shared = PATTERNS.find((pattern) => pattern.together && pattern.policy === query);
  const { process: drawn, time } = shared ? inTurn(meetingsOf(shared)) : { process, time: run2.time };
  const search = query ? searched(drawn, query) : null;
  const hits = new Set(search?.steps);
  const timed = time.some(Boolean);
  const bars = timed && !shared && columns >= WIDE ? BAR : 0;
  const room = Math.max(1, timed ? columns - CLOCK - bars - 1 : columns);
  const written2 = form === "graph" && !shared ? graph(drawn, room, hits) : { heading: null, rows: layout(drawn, room, !shared) };
  const lines = written2.rows.map((line) => clipped(line, room).map((each) => marked(each, hits)));
  return {
    summary: summary(process, run2.time),
    heading: written2.heading && timed ? right(written2.heading, "time", columns) : written2.heading,
    doing: doing(process),
    trace: (timed ? (shared ? started : clocked)(lines, time, columns, bars) : lines).map(joined),
    patterns: PATTERNS.flatMap((pattern) => {
      const count = pattern.together ? meetingsOf(pattern).length : matches(process, pattern.policy, { partial: true }).length;
      return count ? [{ ...pattern, count }] : [];
    }),
    search: search && { text: search.text, count: search.count, error: search.error },
    marked: lines.flatMap((line, index) => line.some((each) => each.marked) ? [index] : [])
  };
}
function inTurn(meetings) {
  const { node, time } = timedSequence(meetings.map(({ process, time: own }) => ({ node: process, time: own, branches: [] })));
  return { process: node, time };
}
function doing(process) {
  const last = process.t === "seq" ? process.items[process.items.length - 1] : process;
  if (last?.t !== "step") return children(process).length ? "working" : null;
  if (last.actor === "model") return null;
  return last.actor === "human" ? "thinking" : spoken(last);
}
function searched(process, text2) {
  try {
    const found = matches(process, text2, { partial: true });
    return { text: text2, count: found.length, error: null, steps: found.flatMap((hit) => hit.steps) };
  } catch (error) {
    return { text: text2, count: 0, error: (error instanceof Error ? error.message : String(error)).split("\n")[0], steps: [] };
  }
}
var marked = (each, hits) => each.steps?.some((step2) => hits.has(step2)) ? { ...each, marked: true } : each;
function elapsed(intervals) {
  let [start2, end] = [Infinity, -Infinity];
  for (const interval2 of intervals) {
    if (!interval2) continue;
    start2 = Math.min(start2, interval2[0]);
    end = Math.max(end, interval2[1]);
  }
  return end >= start2 ? end - start2 : null;
}
var right = (line, text2, columns) => [...line, span(text2.padStart(columns - width(line)), "muted")];
var typical = (values) => [...values].sort((a, b) => a - b)[Math.ceil(USUAL * (values.length - 1))];
function clocked(lines, time, columns, bars) {
  const taken = lines.map((line) => elapsed(line.flatMap((each) => (each.steps ?? []).map((step2) => time[step2]))) ?? 0);
  const most = typical(taken.filter(Boolean));
  return lines.map(
    (line, index) => taken[index] ? right(line, `${bars ? bar(Math.min(1, taken[index] / most), bars) : ""}${duration(taken[index]).padStart(CLOCK)}`, columns) : line
  );
}
function started(lines, time, columns) {
  return lines.map((line) => {
    const own = line.filter(({ text: text2, steps: at }) => at && !text2.endsWith("{")).flatMap(({ steps: at = [] }) => at);
    const start2 = own.length ? time[own[0]]?.[0] : void 0;
    return start2 === void 0 ? line : right(line, timeOf(start2), columns);
  });
}
function summary(process, time) {
  const failed = steps(process).filter(([step2]) => step2.failed).length;
  const recovered = failures(process).filter(({ isRecovered }) => isRecovered).length;
  const taken = elapsed(time);
  return [
    span(plural(stepCount(process), "step"), "muted"),
    ...taken === null ? [] : [span(` \xB7 ${duration(taken)}`, "muted")],
    ...failed ? [span(" \xB7 ", "muted"), span(`${failed} failed`, "fail")] : [],
    ...recovered ? [span(" \xB7 ", "muted"), span(`${recovered} recovered`, "good")] : []
  ];
}

// src/text/screen.ts
var START = { shown: null, subject: null, query: null, form: "graph", top: "tail" };
var LIVE = 5e3;
var AWAY = 6e5;
var WAITING = [
  [span("Waiting for an agent.", "strong")],
  [span("Start Claude Code or Codex in this folder, or follow other traces with agentwatch live logs/", "muted")]
];
function state({ modified }, doing2, now) {
  const idle = now - modified;
  if (idle < LIVE) return span(`\u25CF ${doing2 ?? "live"}`, "good");
  if (idle >= AWAY) return span(`idle ${duration(idle / 1e3)}`, "muted");
  return doing2 ? span(`\u25CF ${doing2} ${duration(idle / 1e3)}`, "good") : span(`\u25CF your turn ${duration(idle / 1e3)}`, "human");
}
function header(shown2, doing2, now) {
  const { project, name, position, total } = shown2;
  return [
    span(project, "strong"),
    span(` \xB7 ${short(name)} \xB7 `, "muted"),
    state(shown2, doing2, now),
    ...total > 1 ? [span(` \xB7 ${position} of ${total}`, "muted")] : []
  ];
}
var patternLines = ({ patterns }, query) => patterns.map(({ name, policy, count }, index) => [
  span(`${index + 1} `, "strong"),
  { ...span(`${name} \xD7${count}`, "fail"), ...policy === query ? { marked: true } : {} }
]);
function searchLine({ search }) {
  if (!search) return [];
  return [[span(search.text), search.error ? span(`  ${search.error}`, "fail") : span(`  ${search.count} found`, "muted")]];
}
var centered = (line, room, end) => Math.min(Math.max(0, line - Math.floor(room / 2)), end);
function topOf(top, marked2, room, end) {
  if (typeof top === "number") return Math.min(top, end);
  return top === "match" && marked2.length ? centered(marked2[marked2.length - 1], room, end) : end;
}
function draw({ shown: shown2, subject, query, form, top: wanted }, { columns, rows }, now) {
  const found = subject ? scene(subject, columns, query, form) : null;
  const above = shown2 && found ? [header(shown2, found.doing, now), found.summary, [], ...found.heading ? [found.heading] : []] : [];
  const patterns = found ? patternLines(found, query) : [];
  const search = found ? searchLine(found) : [];
  const room = Math.max(1, rows - above.length - patterns.length - search.length);
  const lines = found?.trace ?? WAITING;
  const end = Math.max(0, lines.length - room);
  const top = topOf(wanted, found?.marked ?? [], room, end);
  return { above, body: lines.slice(top, top + room), patterns, search, scene: found, top, room, end };
}
var scrolled = (view, line, { end }) => ({ ...view, top: line >= end ? "tail" : Math.max(0, line) });
var searched2 = (view, query) => ({ ...view, query, top: query ? "match" : "tail" });
var other = ({ form }) => form === "graph" ? "grammar" : "graph";
var switched = (view) => ({ ...view, form: other(view), top: view.query ? "match" : "tail" });
function toggled(view, index, { scene: found }) {
  const pattern = found?.patterns[index];
  return pattern ? searched2(view, pattern.policy === view.query ? null : pattern.policy) : view;
}

// src/standards/messages.ts
var ROLES = MESSAGES.roles;
var HOSTED = new Set(MESSAGES.hosted);
var CALLS = new Set(MESSAGES.calls);
var SUBAGENTS = new Set(MESSAGES.subagents);
var RESOURCES = MESSAGES.resources;
var INVOKED = /* @__PURE__ */ new Set(["function_call", "custom_tool_call"]);
var RETURNED = /* @__PURE__ */ new Set(["function_call_output", "custom_tool_call_output"]);
var ITEMS = /* @__PURE__ */ new Set(["message", "reasoning", ...INVOKED, ...RETURNED, ...HOSTED]);
var call = (id, name, start2, actor = "tool") => ({
  id,
  name,
  resource: null,
  start: start2,
  actor,
  bodies: [],
  failed: false,
  end: null
});
var earliest = (...values) => values.find((value) => value !== null) ?? null;
var Transcript = class {
  turns = [];
  pending = /* @__PURE__ */ new Map();
  keyed = /* @__PURE__ */ new Map();
  open = false;
  clock = null;
  human(at) {
    this.turns.push({ actor: "human", start: at, end: at, calls: [] });
    this.open = false;
    this.tick(at);
  }
  model(calls = [], { merge = false, at = null, key: key2 = null, actor = "model" } = {}) {
    let turn = key2 !== null ? this.keyed.get(key2) : void 0;
    if (!turn && merge && this.open) turn = this.turns[this.turns.length - 1];
    if (!turn) {
      turn = { actor, start: earliest(this.clock, at), end: at, calls: [] };
      this.turns.push(turn);
      this.open = true;
      if (key2 !== null) this.keyed.set(key2, turn);
    }
    turn.end = earliest(at, turn.end);
    for (const each of calls) {
      turn.calls.push(each);
      if (each.id !== null) this.pending.set(each.id, each);
    }
    this.tick(at);
  }
  result(id, failed, at) {
    this.open = false;
    const found = id !== null ? this.pending.get(id) : void 0;
    if (found) {
      found.failed = found.failed || failed;
      found.end = earliest(at, found.end);
    }
    this.tick(at);
  }
  tick(at) {
    if (at !== null) this.clock = at;
  }
};
var LAUNCH = /^agent-(.+)\.meta\.json$/;
function launched(file, found) {
  const agentId = LAUNCH.exec(file)?.[1];
  return agentId ? objects(found).map((launch) => ({ ...launch, agentId })) : found;
}
function claudeCode(source) {
  const lines = records(source).filter(isObject).filter((item) => (item.type === "user" || item.type === "assistant") && isObject(item.message));
  const sessions = /* @__PURE__ */ new Map();
  const threads = /* @__PURE__ */ new Map();
  for (const line of lines) {
    const [table, key2] = line.isSidechain === true ? [threads, line.agentId] : [sessions, line.sessionId];
    append(table, text(key2) || "", line);
  }
  const links = launches(objects(records(source)));
  return runs([...sessions].map(([id, group], index) => [id || String(index), session(group, threads, links, directory(group), 0)]));
}
function launches(lines) {
  const links = /* @__PURE__ */ new Map();
  for (const line of lines) {
    const started2 = text(line.toolUseId);
    const agent = text(first(mapping(line.toolUseResult).agentId, started2 && line.agentId));
    if (!agent) continue;
    for (const id of [started2, ...blocks(mapping(line.message)).map((block) => text(block.tool_use_id))]) if (id) links.set(id, agent);
  }
  return links;
}
var directory = (lines) => lines.map((line) => text(line.cwd)).find(Boolean) ?? null;
function session(lines, threads, links, base, depth) {
  const transcript = new Transcript();
  for (const line of lines) {
    if (line.isMeta === true || line.isCompactSummary === true) continue;
    const message = mapping(line.message);
    const at = instant(line.timestamp);
    if (line.type === "user") {
      user(message, transcript, at, depth === 0);
      continue;
    }
    const calls = callsIn(message, at, base);
    const byId = new Map(calls.filter((each) => each.id).map((each) => [each.id, each]));
    for (const block of blocks(message)) {
      const found = byId.get(text(block.id));
      if (block.type !== "tool_use" || !SUBAGENTS.has(text(block.name) ?? "") || !found) continue;
      found.actor = "agent";
      found.name = mapping(block.input).subagent_type;
      const thread = (threads.get(links.get(found.id ?? "") ?? "") ?? []).filter((each) => !copies(each, message));
      if (thread.length && depth < READ_DEPTH) found.bodies.push(session(thread, threads, links, base, depth + 1));
    }
    transcript.model(calls, { at, key: text(message.id) || text(line.uuid) });
  }
  return transcript;
}
var copies = (line, launch) => Boolean(text(launch.id)) && text(mapping(line.message).id) === text(launch.id);
function runs(transcripts) {
  return transcripts.map(([id, transcript]) => trace2(transcript, id)).filter((each) => each !== null);
}
function trace2(transcript, id) {
  const process = build(transcript, 0);
  if (process.node === EMPTY) return null;
  return run(id, process);
}
function build(transcript, depth) {
  return timedSequence(
    transcript.turns.flatMap((turn) => [
      timedStep(turn.actor, {}, interval(turn.start, turn.end)),
      timedParallel(turn.calls.map((each) => invoke(each, depth)))
    ])
  );
}
function invoke(each, depth) {
  const bodies = depth < READ_DEPTH ? each.bodies : [];
  const body = timedParallel(bodies.map((nested) => build(nested, depth + 1)));
  const fields = { name: literal(each.name), resource: each.resource, failed: each.failed };
  return timedStep(each.actor, fields, interval(each.start, earliest(each.end, each.start)), body);
}
var interval = (start2, end) => start2 !== null && end !== null && end >= start2 ? [start2, end] : null;
function resourceOf(name, input, base = null) {
  let fields = input;
  if (typeof input === "string") {
    try {
      fields = JSON.parse(input);
    } catch {
      return null;
    }
  }
  const found = RESOURCES.map((key2) => mapping(fields)[key2]).find((value) => typeof value === "string" && value.length > 0);
  if (!found) return isShell(name) ? commandOf(fields) : null;
  if (base === null || !["/", "\\"].some((separator) => found.startsWith(base + separator))) return literal(found);
  return literal(found.slice(base.length + 1).replace(/\\/g, "/"));
}
function placed2(found, input, base = null) {
  found.resource = resourceOf(text(found.name), input, base);
  return found;
}
function callsIn(message, at, base = null) {
  const calls = objects(message.tool_calls).map((each) => {
    const fn = mapping(each.function);
    const label2 = first(fn.name, typeof each.function === "string" ? each.function : null, each.name);
    return placed2(call(text(each.id), label2, at), first(fn.arguments, each.arguments), base);
  });
  const legacy = message.function_call;
  if (isObject(legacy)) calls.push(placed2(call(text(legacy.name), legacy.name, at), legacy.arguments, base));
  for (const block of blocks(message)) {
    const gemini = block.functionCall;
    const bedrock = block.toolUse;
    if (CALLS.has(text(block.type) ?? "")) calls.push(placed2(call(text(block.id), block.name, at), block.input, base));
    else if (isObject(gemini)) calls.push(placed2(call(text(first(gemini.id, gemini.name)), gemini.name, at), gemini.args, base));
    else if (isObject(bedrock)) calls.push(placed2(call(text(bedrock.toolUseId), bedrock.name, at), bedrock.input, base));
  }
  return calls;
}
function outcome2(block) {
  const gemini = block.functionResponse;
  const bedrock = block.toolResult;
  if (block.type === "tool_result") return [text(block.tool_use_id), truthy(block.is_error)];
  if (isObject(gemini)) return [text(first(gemini.id, gemini.name)), "error" in mapping(gemini.response)];
  if (isObject(bedrock)) return [text(bedrock.toolUseId), bedrock.status === "error"];
  return null;
}
function user(message, transcript, at, spoken2 = true) {
  const all = blocks(message);
  const outcomes = all.map(outcome2).filter((each) => each !== null);
  for (const [id, erred] of outcomes) transcript.result(id, erred, at);
  const content = message.content;
  const said = typeof content === "string" || outcomes.length < all.length;
  if (spoken2 && said && !injected(content, all)) transcript.human(at);
}
function injected(content, all) {
  const texts = typeof content === "string" ? [content] : all.map((block) => text(block.text) ?? "");
  return texts.length > 0 && texts.every((each) => MESSAGES.injected.some((prefix) => each.trimStart().startsWith(prefix)));
}
var blocks = (message) => [...objects(message.content), ...objects(message.parts)];

// src/pane/transcript.ts
var CHUNK = 4 * 1024 * 1024;
var NEWLINE = 10;
var RESCAN = 15;
var Tail = class {
  constructor(files, path) {
    this.files = files;
    this.path = path;
  }
  lines = [];
  modified = 0;
  seen = 0;
  rest = new Uint8Array();
  async advance() {
    const { size: size2, mtimeMs } = await this.files.stat(this.path);
    this.modified = mtimeMs;
    if (size2 === this.seen) return false;
    if (size2 < this.seen) [this.lines, this.seen, this.rest] = [[], 0, new Uint8Array()];
    while (this.seen < size2) {
      const bytes = await this.files.read(this.path, this.seen, Math.min(CHUNK, size2 - this.seen));
      if (!bytes.length) break;
      this.seen += bytes.length;
      this.take(bytes);
    }
    return true;
  }
  take(bytes) {
    const joined2 = new Uint8Array(this.rest.length + bytes.length);
    joined2.set(this.rest);
    joined2.set(bytes, this.rest.length);
    const end = joined2.lastIndexOf(NEWLINE) + 1;
    this.rest = joined2.slice(end);
    for (const line of new TextDecoder().decode(joined2.subarray(0, end)).split("\n")) this.lines.push(...records(line));
  }
};
var Session = class {
  constructor(files, path) {
    this.files = files;
    this.folder = `${path.replace(/\.jsonl$/, "")}/subagents`;
    this.tails = /* @__PURE__ */ new Map([[path, new Tail(files, path)]]);
  }
  run = null;
  modified = 0;
  folder;
  tails;
  launches = /* @__PURE__ */ new Map();
  async advance() {
    let isChanged = await this.discover();
    const tails = [...this.tails.values()];
    for (const tail of tails) isChanged = await tail.advance() || isChanged;
    if (isChanged) this.run = claudeCode([...tails.flatMap((tail) => tail.lines), ...[...this.launches.values()].flat()])[0] ?? null;
    this.modified = Math.max(...tails.map((tail) => tail.modified));
  }
  async discover() {
    let isChanged = false;
    for (const name of (await this.files.list(this.folder).catch(() => [])).sort()) {
      const path = `${this.folder}/${name}`;
      if (name.endsWith(".jsonl") && !this.tails.has(path)) this.tails.set(path, new Tail(this.files, path));
      if (!LAUNCH.test(name) || this.launches.has(path)) continue;
      const { size: size2 } = await this.files.stat(path);
      this.launches.set(path, launched(name, records(new TextDecoder().decode(await this.files.read(path, 0, size2)))));
      isChanged = true;
    }
    return isChanged;
  }
};
function follow(files, path) {
  const folder = path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")));
  const own = new Session(files, path);
  const others = /* @__PURE__ */ new Map();
  let subject = null;
  let turns2 = 0;
  const discover = async () => {
    for (const name of await files.list(folder)) {
      const other2 = `${folder}/${name}`;
      if (!name.endsWith(".jsonl") || other2 === path || others.has(other2)) continue;
      if (own.modified - (await files.stat(other2)).mtimeMs < NEARBY) others.set(other2, new Session(files, other2));
    }
  };
  const nearby = async () => {
    if (turns2++ % RESCAN === 0) await discover().catch(() => void 0);
    for (const [other2, session2] of others) await session2.advance().catch(() => others.delete(other2));
    return [...others.values()].flatMap(({ run: run2 }) => run2 ?? []);
  };
  return async () => {
    await own.advance();
    const found = await nearby();
    subject = own.run && subjectOf(subject, own.run, found);
    return { subject, modified: own.modified };
  };
}

// src/pane/register.ts
var PANE = "agentwatch";
var SEAT = { columns: 64, rows: 24 };
var REFRESH = 1e3;
var CONTROLS = 2;
var STYLES = {
  plain: {},
  strong: { bold: true },
  muted: { dimColor: true },
  fail: { color: "error" },
  good: { color: "success" },
  model: { color: "magenta" },
  tool: { color: "cyan" },
  look: { color: "cyan" },
  change: { color: "magenta" },
  run: { color: "blue" },
  agent: { color: "yellow" },
  human: { color: "blue" },
  code: {},
  _: {}
};
var state2 = { view: START, drawn: null, timer: null, followed: null, isReading: false };
var nameOf2 = (path) => path.split(/[\\/]/).at(-1) ?? path;
function filesOf($) {
  return {
    stat: (path) => $.fs.stat(path),
    list: async (folder) => (await $.fs.list(folder)).map(({ name }) => name),
    read: async (path, offset2, length) => Uint8Array.fromBase64((await $.fs.read(path, { as: "bytes", offset: offset2, length })).base64)
  };
}
async function refresh($) {
  if (state2.isReading) return;
  state2.isReading = true;
  try {
    const { transcriptPath: path } = await $.session.info();
    if (!path) return;
    if (state2.followed?.path !== path) state2.followed = { path, advance: follow(filesOf($), path) };
    const { subject, modified } = await state2.followed.advance();
    const project = nameOf2(await $.session.root());
    const name = nameOf2(path).replace(/\.jsonl$/, "");
    state2.view = { ...state2.view, subject, shown: { project, name, modified, position: 1, total: 1 } };
  } catch {
    state2.followed = null;
  } finally {
    state2.isReading = false;
    $.ui.invalidate("ui.render");
  }
}
function start($) {
  if (state2.timer) return;
  state2.timer = $.clock.every(REFRESH, () => void refresh($));
  void refresh($);
}
function change($, view) {
  state2.view = view;
  $.ui.invalidate("ui.render");
}
function pane($, event, drawn) {
  const { Box, Text, Button, Input } = $.ui.resolve(event);
  const words = (line) => line.map((each) => h(Text, { ...STYLES[each.tone], ...each.marked ? { inverse: true } : {} }, each.text));
  const row = (line) => h(Text, { wrap: "truncate-end", mono: true }, line.length ? words(line) : " ");
  return h(
    Box,
    { flexDirection: "column" },
    [...drawn.above, ...drawn.body].map(row),
    drawn.patterns.map(
      ([, { text: text2, marked: marked2 }], index) => h(
        Button,
        { key: `pattern-${index}`, hotkey: String(index + 1), plain: true, onPress: () => change($, toggled(state2.view, index, drawn)) },
        marked2 ? `${text2} (shown)` : text2
      )
    ),
    drawn.search.map(row),
    h(Button, { key: "form", hotkey: "g", plain: true, onPress: () => change($, switched(state2.view)) }, `show the ${other(state2.view)}`),
    h(Input, {
      key: "query",
      label: "find ",
      placeholder: "tool! -> model -> tool",
      submitLabel: "find",
      onSubmit: (text2) => change($, searched2(state2.view, text2.trim() || null))
    })
  );
}
function register(on) {
  on("session.start", async ($, event, next) => {
    await $.command.register({
      name: "agentwatch",
      description: "See what this session looked at, changed and ran, or find a pattern in it",
      argumentHint: "[pattern]",
      immediate: true
    });
    return next(event);
  });
  on("command.run", { command: "agentwatch" }, async ($, { args }) => {
    if (args.trim()) change($, searched2(state2.view, args.trim()));
    await $.ui.open({ id: PANE, title: PANE, ...SEAT });
    return {};
  });
  on("ui.close", { id: PANE }, async (_, event, next) => {
    const closed = await next(event);
    state2.timer?.cancel();
    state2.timer = null;
    return closed;
  });
  on("ui.scroll", { requestId: PANE }, ($, { by }) => {
    if (state2.drawn) change($, scrolled(state2.view, state2.drawn.top + by, state2.drawn));
    return {};
  });
  on("ui.render", { component: "Pane", requestId: PANE }, async ($, event) => {
    start($);
    const { bodyColumns: columns, scroll } = event.props;
    state2.drawn = draw(state2.view, { columns, rows: scroll.bodyRows - CONTROLS }, await $.clock.now());
    return pane($, event, state2.drawn);
  });
}
export {
  register
};
