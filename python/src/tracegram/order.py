from __future__ import annotations

from collections.abc import Callable

from .syntax import Node, Par, Seq, Step
from .trace import walk

Test = Callable[[Step], bool]
Witness = int | None


def related(run: Node, left: Test, right: Test, order: str) -> dict[int, Witness]:
    return _Relation(left, right).walk(run, order)


class _Relation:
    def __init__(self, left: Test, right: Test):
        self.left, self.right = left, right
        self.sizes: dict[int, tuple[Node, int]] = {}
        self.found: dict[int, Witness] = {}

    def walk(self, run: Node, order: str) -> dict[int, Witness]:
        {"after": self.earlier, "before": self.later, "with": self.beside}[order](run, 0, None)
        return self.found

    def size(self, node: Node) -> int:
        if id(node) not in self.sizes:
            self.sizes[id(node)] = (node, sum(1 for _ in walk(node)))
        return self.sizes[id(node)][1]

    def placed(self, items: tuple[Node, ...], base: int) -> list[tuple[Node, int]]:
        placed, at = [], base
        for item in items:
            placed.append((item, at))
            at += self.size(item)
        return placed

    def first(self, node: Node, base: int) -> Witness:
        if isinstance(node, Step):
            if self.right(node):
                return base
            return self.first(node.body, base + 1) if node.body is not None else None
        for item, at in self.placed(_items(node), base):
            if (hit := self.first(item, at)) is not None:
                return hit
        return None

    def earlier(self, node: Node, base: int, seen: Witness) -> None:
        if isinstance(node, Step):
            if self.left(node):
                self.found[base] = seen
            if node.body is not None:
                own = base if self.right(node) else None
                self.earlier(node.body, base + 1, seen if seen is not None else own)
            return
        carried = seen
        for item, at in self.placed(_items(node), base):
            self.earlier(item, at, carried if isinstance(node, Seq) else seen)
            if isinstance(node, Seq) and carried is None:
                carried = self.first(item, at)

    def later(self, node: Node, base: int, ahead: Witness) -> None:
        if isinstance(node, Step):
            if self.left(node):
                inside = self.first(node.body, base + 1) if node.body is not None else None
                self.found[base] = inside if inside is not None else ahead
            if node.body is not None:
                self.later(node.body, base + 1, ahead)
            return
        carried = ahead
        for item, at in reversed(self.placed(_items(node), base)):
            self.later(item, at, carried if isinstance(node, Seq) else ahead)
            if isinstance(node, Seq):
                hit = self.first(item, at)
                carried = hit if hit is not None else carried

    def beside(self, node: Node, base: int, alongside: Witness) -> None:
        if isinstance(node, Step):
            if self.left(node):
                self.found[base] = alongside
            if node.body is not None:
                self.beside(node.body, base + 1, alongside)
            return
        branches = self.placed(_items(node), base)
        if not isinstance(node, Par):
            for item, at in branches:
                self.beside(item, at, alongside)
            return
        hits = [self.first(item, at) for item, at in branches]
        for k, (item, at) in enumerate(branches):
            other = next((hit for j, hit in enumerate(hits) if j != k and hit is not None), None)
            self.beside(item, at, alongside if alongside is not None else other)


def _items(node: Node) -> tuple[Node, ...]:
    if isinstance(node, Seq):
        return node.items
    if isinstance(node, Par):
        return node.branches
    return ()
