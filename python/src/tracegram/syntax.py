from __future__ import annotations

import json
import re
from dataclasses import dataclass

from .display import Displayable

ACTORS = ("model", "tool", "agent", "human", "code")
ANY = "_"
ORDERS = ("after", "before", "with")
MAX_DEPTH = 64
MAX_STEPS = 100_000
MAX_CLAUSES = 1_000

IDENTIFIER = re.compile(r"\$?[A-Za-z_][A-Za-z0-9_]*")
SURROGATE = re.compile("[\ud800-\udfff]")


class Node(Displayable):
    def __str__(self) -> str:
        return render(self)

    def __repr__(self) -> str:
        return f"parse({str(self)!r})"


@dataclass(frozen=True)
class Rep:
    role: str
    medium: str | None = None
    many: bool = False

    def __str__(self) -> str:
        medium = f":{self.medium}" if self.medium else ""
        return f"{self.role}{medium}{'[]' if self.many else ''}"


@dataclass(frozen=True)
class Sig:
    inputs: tuple[Rep, ...] = ()
    outputs: tuple[Rep, ...] = ()

    def __str__(self) -> str:
        inputs = ", ".join(map(str, self.inputs))
        outputs = "=> " + ", ".join(map(str, self.outputs)) if self.outputs else ""
        return f"({' '.join(part for part in (inputs, outputs) if part)})"


@dataclass(frozen=True, repr=False)
class Step(Node):
    actor: str
    name: str | None = None
    sig: Sig | None = None
    body: Node | None = None
    failed: bool = False
    resource: str | None = None
    negated: bool = False


@dataclass(frozen=True, repr=False)
class Seq(Node):
    items: tuple[Node, ...]


@dataclass(frozen=True, repr=False)
class Par(Node):
    branches: tuple[Node, ...]


@dataclass(frozen=True, repr=False)
class Alt(Node):
    options: tuple[Node, ...]


@dataclass(frozen=True, repr=False)
class Repeat(Node):
    node: Node
    lo: int = 0
    hi: int | None = None
    parallel: bool = False


@dataclass(frozen=True, repr=False)
class Gap(Node):
    pass


EMPTY = Seq(())
GAP = Gap()


@dataclass(frozen=True)
class Design:
    process: Node

    def __str__(self) -> str:
        return str(self.process)


@dataclass(frozen=True)
class Absent:
    pattern: Node

    def __str__(self) -> str:
        return f"no {self.pattern}"


@dataclass(frozen=True)
class Rule:
    every: bool
    left: Step
    order: str
    right: Step

    def __str__(self) -> str:
        return f"{'every' if self.every else 'no'} {self.left} {self.order} {self.right}"


Clause = Design | Absent | Rule
Policy = tuple[Clause, ...]


def is_variable(key: str | None) -> bool:
    return key is not None and key.startswith("$")


def key(value: str) -> str:
    if IDENTIFIER.fullmatch(value):
        return value
    return SURROGATE.sub(lambda found: f"\\u{ord(found.group()):04x}", json.dumps(value, ensure_ascii=False))


def policy_text(policy: Policy) -> str:
    return " & ".join(map(str, policy))


def seq(*items: Node) -> Node:
    flat = tuple(part for item in items for part in (item.items if isinstance(item, Seq) else (item,)))
    return flat[0] if len(flat) == 1 else Seq(flat)


def par(*branches: Node) -> Node:
    flat = tuple(
        part
        for branch in branches
        if branch != EMPTY
        for part in (branch.branches if isinstance(branch, Par) else (branch,))
    )
    return flat[0] if len(flat) == 1 else Par(flat) if flat else EMPTY


def alt(*options: Node) -> Node:
    flat = tuple(part for option in options for part in (option.options if isinstance(option, Alt) else (option,)))
    return flat[0] if len(flat) == 1 else Alt(flat)


def children(node: Node) -> tuple[Node, ...]:
    match node:
        case Step(body=None):
            return ()
        case Step(body=Node() as body):
            return (body,)
        case Seq(items=nodes) | Par(branches=nodes) | Alt(options=nodes):
            return nodes
        case Repeat():
            return (node.node,)
    return ()


def head(step: Step) -> str:
    name = f".{step.name}" if step.name else ""
    resource = f"@{key(step.resource)}" if step.resource else ""
    return f"{'~' if step.negated else ''}{step.actor}{name}{resource}{step.sig or ''}"


def label(step: Step) -> str:
    return head(step) + ("!" if step.failed else "")


def bound(lo: int, hi: int | None, parallel: bool = False) -> str:
    if parallel:
        if lo == 0 and hi is None:
            return "[]"
        return f"[{lo}]" if lo == hi else f"[{lo},{'' if hi is None else hi}]"
    match lo, hi:
        case 0, None:
            return "*"
        case 1, None:
            return "+"
        case 0, 1:
            return "?"
        case _, None:
            return f"{{{lo},}}"
        case _ if lo == hi:
            return f"{{{lo}}}"
        case _:
            return f"{{{lo},{hi}}}"


def render(node: Node) -> str:
    match node:
        case Step(body=None):
            return label(node)
        case Step(body=Node() as body):
            return f"{head(node)}{{ {render(body)} }}{'!' if node.failed else ''}"
        case Repeat(node=Gap()):
            return "(...)" + bound(node.lo, node.hi, node.parallel)
        case Repeat():
            return _wrapped(node.node) + bound(node.lo, node.hi, node.parallel)
        case Gap():
            return "..."
        case Seq():
            return " -> ".join(map(_wrapped, node.items))
        case Par():
            return " || ".join(map(_wrapped, node.branches))
        case Alt():
            return " | ".join(map(_wrapped, node.options))
    raise TypeError(f"not a process node: {node!r}")


def _wrapped(node: Node) -> str:
    return f"({render(node)})" if isinstance(node, (Seq, Par, Alt)) else render(node)
