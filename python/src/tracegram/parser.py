from __future__ import annotations

import json
import re
from collections.abc import Callable

from .syntax import (
    ACTORS,
    ANY,
    GAP,
    MAX_CLAUSES,
    MAX_DEPTH,
    MAX_STEPS,
    ORDERS,
    Absent,
    Clause,
    Design,
    Node,
    Policy,
    Rep,
    Repeat,
    Rule,
    Sig,
    Step,
    alt,
    par,
    seq,
)

VISIBLE = re.compile(r"[^ \t\n\r]")
TOKEN = re.compile(
    r'(\.\.\.|->|=>|\|\||[|(){}\[\]*+?!,:.~@$&])|([0-9]+)|([A-Za-z_][A-Za-z0-9_]*)|("(?:[^"\\\n]|\\.)*")'
)
JOINS: dict[str, Callable[..., Node]] = {"->": seq, "||": par, "|": alt}
QUANTIFIERS = ("every", "no")


class ParseError(ValueError):
    def __init__(self, reason: str, position: int, text: str):
        super().__init__(f"{reason} at {position}\n  {text}\n  {' ' * position}^")
        self.reason, self.position, self.text = reason, position, text


def parse(text: str | Node) -> Node:
    if isinstance(text, Node):
        return text
    if not isinstance(text, str):
        raise TypeError(f"parse expects an expression string or a Node, found {type(text).__name__}")
    return Parser(text).expression()


def parse_policy(text: str | Node | Policy) -> Policy:
    if isinstance(text, Node):
        return (Design(text),)
    if isinstance(text, tuple):
        return text
    if not isinstance(text, str):
        raise TypeError(f"parse_policy expects a policy string, found {type(text).__name__}")
    return Parser(text).policy()


def tokenize(text: str) -> list[tuple[str, str, int]]:
    tokens, position = [], 0
    while found := VISIBLE.search(text, position):
        position = found.start()
        match = TOKEN.match(text, position)
        if not match:
            raise ParseError("unexpected character", position, text)
        symbol, number, _, quoted = match.groups()
        if quoted:
            tokens.append(("string", _unquoted(text, position, quoted), position))
        else:
            tokens.append((symbol or ("number" if number else "name"), match.group(), position))
        position = match.end()
    return [*tokens, ("end", "", len(text))]


def _unquoted(text: str, position: int, raw: str) -> str:
    try:
        return json.loads(raw)
    except ValueError:
        raise ParseError("invalid string", position, text) from None


class Parser:
    def __init__(self, text: str):
        self.text = text
        self.tokens = tokenize(text)
        self.index = 0
        self.depth = 0

    def expression(self) -> Node:
        node = self.process()
        self.expect("end")
        return node

    def policy(self) -> Policy:
        clauses = [self.clause()]
        while self.accept("&"):
            if len(clauses) == MAX_CLAUSES:
                raise ParseError(f"more than {MAX_CLAUSES} clauses", self.position, self.text)
            clauses.append(self.clause())
        self.expect("end")
        return tuple(clauses)

    def clause(self) -> Clause:
        kind, value, _ = self.tokens[self.index]
        if kind != "name" or value not in QUANTIFIERS:
            return Design(self.process())
        self.index += 1
        every = value == "every"
        position = self.position
        left = self.process()
        if not every and not self.ordering():
            return Absent(left)
        step = self.single(left, position)
        order = self.order()
        following = self.position
        return Rule(every, step, order, self.single(self.process(), following))

    def single(self, node: Node, position: int) -> Step:
        if not isinstance(node, Step):
            raise ParseError("a rule relates one step to another", position, self.text)
        return node

    def ordering(self) -> bool:
        kind, value, _ = self.tokens[self.index]
        return kind == "name" and value in ORDERS

    def order(self) -> str:
        if not self.ordering():
            raise ParseError(f"expected {', '.join(ORDERS)}", self.position, self.text)
        value = self.tokens[self.index][1]
        self.index += 1
        return value

    def process(self) -> Node:
        first = self.term()
        operator = self.peek()
        if operator not in JOINS:
            return first
        items = [first]
        while self.accept(operator):
            items.append(self.term())
        if self.peek() in JOINS:
            raise ParseError(
                f'cannot mix "{operator}" and "{self.peek()}" without parentheses', self.position, self.text
            )
        return JOINS[operator](*items)

    def term(self) -> Node:
        if self.peek() == "...":
            return self.gap()
        node = self.unit()
        while (quantified := self.quant(node)) is not None:
            node = quantified
        return node

    def gap(self) -> Node:
        self.index += 1
        if self.peek() in ("*", "+", "?", "[", "{"):
            raise ParseError("'...' already matches any number of steps", self.position, self.text)
        return GAP

    def unit(self) -> Node:
        return self.nested("(", ")") if self.peek() == "(" else self.step()

    def nested(self, opening: str, closing: str) -> Node:
        position = self.position
        self.expect(opening)
        self.depth += 1
        if self.depth > MAX_DEPTH:
            raise ParseError(f"nested more than {MAX_DEPTH} levels deep", position, self.text)
        node = self.process()
        self.expect(closing)
        self.depth -= 1
        return node

    def step(self) -> Step:
        position = self.position
        negated = self.accept("~")
        if negated and self.peek() == "(":
            raise ParseError("'~' applies to one step, not to a group", position, self.text)
        actor = self.expect("name")
        if actor in QUANTIFIERS:
            raise ParseError(f"'{actor}' starts a rule, which belongs in a policy", position, self.text)
        if actor not in (*ACTORS, ANY):
            raise ParseError(f"unknown actor '{actor}', expected one of {', '.join(ACTORS)}", position, self.text)
        if negated and actor == ANY:
            raise ParseError("'~_' matches no step", position, self.text)
        name = self.key(quotable=False) if self.accept(".") else None
        resource = self.key(quotable=True) if self.accept("@") else None
        sig = self.sig() if self.peek() == "(" else None
        body = self.nested("{", "}") if self.peek() == "{" and self.peek(1) != "number" else None
        return Step(actor, name, sig, body, self.accept("!"), resource, negated)

    def key(self, quotable: bool) -> str:
        if self.accept("$"):
            return f"${self.expect('name')}"
        kind, value, position = self.tokens[self.index]
        if not quotable or kind != "string":
            return self.expect("name")
        if not value:
            raise ParseError("a key cannot be empty", position, self.text)
        if value.startswith("$"):
            raise ParseError("a quoted key cannot start with '$', which marks a variable", position, self.text)
        self.index += 1
        return value

    def sig(self) -> Sig:
        self.expect("(")
        inputs = self.reps(")", "=>")
        outputs = self.reps(")") if self.accept("=>") else ()
        self.expect(")")
        return Sig(inputs, outputs)

    def reps(self, *stops: str) -> tuple[Rep, ...]:
        if self.peek() in stops:
            return ()
        reps = [self.rep()]
        while self.accept(","):
            reps.append(self.rep())
        return tuple(reps)

    def rep(self) -> Rep:
        role = self.expect("name")
        medium = self.expect("name") if self.accept(":") else None
        many = self.accept("[") and bool(self.expect("]"))
        return Rep(role, medium, many)

    def quant(self, node: Node) -> Node | None:
        if self.accept("*"):
            return Repeat(node, 0, None)
        if self.accept("+"):
            return Repeat(node, 1, None)
        if self.accept("?"):
            return Repeat(node, 0, 1)
        if self.peek() == "[":
            return self.bounds(node, "[", "]")
        if self.peek() == "{":
            return self.bounds(node, "{", "}")
        return None

    def bounds(self, node: Node, opening: str, closing: str) -> Repeat:
        position = self.position
        parallel = opening == "["
        self.expect(opening)
        if parallel and self.accept(closing):
            return Repeat(node, 0, None, parallel)
        lo = hi = self.count()
        if self.accept(","):
            hi = self.count() if self.peek() == "number" else None
        self.expect(closing)
        if hi is not None and hi < lo:
            raise ParseError(f"empty bound {opening}{lo},{hi}{closing}", position, self.text)
        return Repeat(node, lo, hi, parallel)

    def count(self) -> int:
        position = self.position
        value = self.expect("number")
        n = int(value) if len(value) <= 9 else MAX_STEPS + 1
        if n > MAX_STEPS:
            raise ParseError(f"count above {MAX_STEPS}", position, self.text)
        return n

    @property
    def position(self) -> int:
        return self.tokens[self.index][2]

    def peek(self, ahead: int = 0) -> str:
        return self.tokens[min(self.index + ahead, len(self.tokens) - 1)][0]

    def accept(self, kind: str) -> bool:
        if self.peek() != kind:
            return False
        self.index += 1
        return True

    def expect(self, kind: str) -> str:
        found, value, position = self.tokens[self.index]
        if found != kind:
            shown = "end of input" if found == "end" else f"'{value}'"
            raise ParseError(f"expected {kind}, found {shown}", position, self.text)
        self.index += 1
        return value
