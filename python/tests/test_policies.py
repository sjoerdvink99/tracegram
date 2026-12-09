import random

import pytest

import tracegram
from tracegram.syntax import GAP, Alt, Node, Par, Repeat, Seq, Step

NAMES = (None, "read", "write", "search")
RESOURCES = (None, None, "a", "b")
PATTERNS = ("tool", "tool!", "model", "agent", "~model", "_", "tool@a", "tool.$x", "tool@$f")
SEEDS = range(1, 101)


def expression(rng: random.Random, depth: int, ground: bool) -> Node:
    roll = rng.random()
    if not ground and roll < 0.05:
        return GAP
    if depth <= 0 or roll < 0.35:
        actor = rng.choice(tracegram.ACTORS)
        body = expression(rng, depth - 1, ground) if actor == "agent" and depth > 0 and rng.random() < 0.5 else None
        negated = not ground and rng.random() < 0.1
        return Step(actor, rng.choice(NAMES), None, body, rng.random() < 0.1, rng.choice(RESOURCES), negated)
    items = tuple(expression(rng, depth - 1, ground) for _ in range(rng.randint(2, 3)))
    if roll < 0.6:
        return Seq(items)
    if roll < 0.75:
        return Par(items)
    if roll < 0.85 and not ground:
        return Alt(items)
    inner = expression(rng, depth - 1, ground)
    if ground:
        return Repeat(inner, 2, 2, rng.random() < 0.5)
    lo = rng.choice((0, 1, 2))
    return Repeat(inner, lo, rng.choice((None, lo, lo + 1)), rng.random() < 0.5)


@pytest.mark.parametrize("seed", SEEDS)
def test_a_design_is_broken_exactly_when_the_run_does_not_conform(seed):
    rng = random.Random(seed)
    run = tracegram.trace(str(expression(rng, 3, True)))
    design = str(expression(rng, 3, False))
    assert (not tracegram.check(run, design)) == tracegram.conforms(run, design)


@pytest.mark.parametrize("seed", SEEDS)
def test_an_absent_pattern_is_broken_exactly_when_it_is_found(seed):
    rng = random.Random(seed)
    run = tracegram.trace(str(expression(rng, 3, True)))
    pattern = str(expression(rng, 2, False))
    assert (not tracegram.check(run, f"no {pattern}")) == (not tracegram.find(run, pattern))


@pytest.mark.parametrize("seed", SEEDS)
def test_a_broken_prefix_stays_broken(seed):
    rng = random.Random(seed)
    prefix = str(expression(rng, 3, True))
    quantifier, order = rng.choice(("every", "no")), rng.choice(tracegram.syntax.ORDERS)
    rule = f"{quantifier} {rng.choice(PATTERNS)} {order} {rng.choice(PATTERNS)}"
    policy = f"({expression(rng, 3, False)}) | ... & {rule} & no {expression(rng, 2, False)}"
    reported = {violation.clause for violation in tracegram.check(prefix, policy, partial=True)}
    for _ in range(3):
        run = f"({prefix}) -> ({expression(rng, 2, True)})"
        assert reported <= {violation.clause for violation in tracegram.check(run, policy)}


@pytest.mark.parametrize("seed", SEEDS)
def test_variables_bind_as_substituting_every_value_would(seed):
    rng = random.Random(seed)
    run = tracegram.trace(str(expression(rng, 3, True)))
    pattern = str(expression(rng, 3, False)).replace(".read", ".$x").replace("@a", "@$f")
    substituted = [
        pattern.replace("$x", name).replace("$f", resource)
        for name in ("read", "write", "search", "zz")
        for resource in ("a", "b", "zz")
    ]
    assert tracegram.conforms(run, pattern) == any(tracegram.conforms(run, each) for each in substituted)
    assert (not tracegram.check(run, f"no {pattern}")) == all(not tracegram.find(run, each) for each in substituted)


def test_violations_name_their_clause_and_steps():
    found = tracegram.check("tool.delete -> human.approve", "every tool.delete after human.approve")
    assert found == [tracegram.Violation("every tool.delete after human.approve", (0,))]


def test_a_policy_can_be_a_parsed_design():
    assert tracegram.check("model", tracegram.parse("model -> tool")) == [tracegram.Violation("model -> tool", ())]


def test_parse_policy_rejects_other_types():
    with pytest.raises(TypeError, match="policy string"):
        tracegram.parse_policy(3)
