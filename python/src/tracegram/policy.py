from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from .order import related
from .parser import parse_policy
from .semantics import bind_step, bindings, deviation, find, tester, variables
from .syntax import Absent, Clause, Design, Node, Policy, Rule, Step
from .trace import Trace, trace


@dataclass(frozen=True)
class Violation:
    clause: str
    steps: tuple[int, ...]


def check(run: Trace | Node | str, policy: Policy | Node | str, partial: bool = False) -> list[Violation]:
    ground = run.process if isinstance(run, Trace) else trace(run).process
    return [
        Violation(str(clause), steps) for clause in parse_policy(policy) for steps in _broken(ground, clause, partial)
    ]


def _broken(run: Node, clause: Clause, partial: bool) -> list[tuple[int, ...]]:
    if isinstance(clause, Design):
        departed = deviation(run, clause.process, partial)
        return [] if departed is None else [departed]
    if isinstance(clause, Absent):
        return [hit.steps for hit in find(run, clause.pattern)]
    if partial and clause.every and clause.order != "after":
        return []
    return _ruled(run, clause)


def _ruled(run: Node, clause: Rule) -> list[tuple[int, ...]]:
    own = variables((clause.left,))
    extra = [name for name in variables((clause.right,)) if name not in own]
    more = bindings(extra, (clause.right,), run)
    found: list[tuple[int, ...]] = []
    for binding in bindings(own, (clause.left,), run):
        left = tester(bind_step(clause.left, binding))
        right = _any([tester(bind_step(clause.right, {**binding, **each})) for each in more])
        for position, witness in related(run, left, right, clause.order).items():
            if clause.every and witness is None:
                found.append((position,))
            if not clause.every and witness is not None:
                found.append(tuple(sorted((position, witness))))
    return sorted(dict.fromkeys(found), key=lambda steps: (steps[0], steps[1] if len(steps) > 1 else -1))


def _any(tests: list[Callable[[Step], bool]]) -> Callable[[Step], bool]:
    return lambda step: any(test(step) for test in tests)
