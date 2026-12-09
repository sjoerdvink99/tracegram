import json
import statistics
from pathlib import Path

import pytest

import tracegram

ASSETS = Path(__file__).parents[2] / "docs" / "assets"
TEAMS = {"run": "task", "step": "step", "parent": "parent", "actor": "actor", "name": "name", "failed": "failed"}
AIRLINE = {"run": "run", "actor": "actor", "name": "tool", "failed": "failed"}
SESSIONS = {"run": "session", "actor": "actor", "name": "name", "resource": "file", "start": "start", "end": "end"}
SESSIONS |= {"failed": "failed"}
KINDS = {"open": "look", "goto": "look", "scroll_up": "look", "scroll_down": "look", "cat": "look", "ls": "look"}
KINDS |= {"search_dir": "search", "search_file": "search", "find_file": "search", "find": "search", "grep": "search"}
KINDS |= {"create": "edit", "rm": "edit", "python": "test", "bash": "test"}
CODING = {"run": "run", "actor": "actor", "failed": "failed", "name": {"field": "tool", "map": KINDS}}
CHANGE = (
    "(tool.book_reservation | tool.cancel_reservation | tool.update_reservation_flights"
    " | tool.update_reservation_baggages | tool.update_reservation_passengers | tool.send_certificate)"
)
UNASKED = f"no {CHANGE} -> ~human* -> {CHANGE}"


def corpus(name: str, mapping: dict) -> tracegram.Corpus:
    return tracegram.Corpus(tracegram.read(ASSETS / name, mapping))


def split(name: str, mapping: dict, field: str) -> dict[str, tracegram.Corpus]:
    groups: dict[str, list] = {}
    for run in tracegram.read(ASSETS / name, {**mapping, "group": field}):
        groups.setdefault(run.meta["group"], []).append(run)
    return {group: tracegram.Corpus(runs) for group, runs in groups.items()}


def runs_with(runs: tracegram.Corpus, query: str) -> int:
    return len(runs.where(query))


def breaking(runs: tracegram.Corpus, policy: str) -> int:
    return runs.check(policy)["trace"].nunique()


@pytest.fixture(scope="module")
def teams():
    return corpus("magentic-one.jsonl", TEAMS)


def test_where_runs_go_wrong(teams):
    decisive = teams.find("_!")
    assert len(teams) == 58 and len(decisive) == 58
    assert decisive["match"].value_counts().to_dict() == {
        "agent.WebSurfer{ model }!": 37,
        "model!": 13,
        "agent.Assistant{ model }!": 5,
        "agent.FileSurfer{ model }!": 2,
        "agent.ComputerTerminal{ model }!": 1,
    }
    turns = [json.loads(line)["step"] for line in (ASSETS / "magentic-one.jsonl").open() if '"failed"' in line]
    assert sum(turn <= 10 for turn in turns) == 36
    after = sum(len(steps) - 1 for steps in teams.find("_! -> ...")["steps"])
    assert round(100 * after / sum(len(list(run.steps())) for run in teams)) == 71


def test_what_failing_airline_runs_do_differently():
    outcome = split("tau-bench.jsonl", AIRLINE, "outcome")
    shares = {
        group: (
            runs_with(runs, "tool.search_direct_flight"),
            runs_with(runs, "tool.transfer_to_human_agents"),
            len(runs),
        )
        for group, runs in outcome.items()
    }
    assert {group: (round(100 * a / n), round(100 * b / n)) for group, (a, b, n) in shares.items()} == {
        "fail": (48, 14),
        "pass": (20, 45),
    }


def test_retrying_the_same_failing_command():
    outcome = split("swe-agent.jsonl", CODING, "outcome")
    counted = {group: (len(runs), runs_with(runs, "tool.$x! -> model -> tool.$x!")) for group, runs in outcome.items()}
    assert counted == {"unresolved": (328, 130), "resolved": (72, 15)}
    for query, expected in [
        ("tool.edit! -> model -> tool.edit", {"unresolved": 48, "resolved": 26}),
        ("tool.edit! -> model -> tool.edit!", {"unresolved": 32, "resolved": 15}),
        ("tool.edit! -> model -> tool.look -> model -> tool.edit", {"unresolved": 8, "resolved": 11}),
    ]:
        assert {group: round(100 * runs_with(runs, query) / len(runs)) for group, runs in outcome.items()} == expected


def test_claude_code_repairs():
    sessions = corpus("claude-code.jsonl", SESSIONS)
    assert len(sessions) == 28
    assert runs_with(sessions, "tool.$x! -> model -> tool.$x!") == 15
    failed = sessions.find("tool.Edit! | tool.Write!")
    assert (len(failed), failed["trace"].nunique()) == (25, 14)
    repair = "(tool.Edit! | tool.Write!) -> model -> tool.Read -> model -> (tool.Edit | tool.Write)"
    assert (len(sessions.find(repair)), runs_with(sessions, repair)) == (12, 7)
    same = "tool.Edit@$f! -> model -> tool.Read@$f -> model -> tool.Edit@$f"
    assert (len(sessions.find(same)), runs_with(sessions, same)) == (6, 3)
    assert len(sessions.find("_ || _!")) == 3
    assert breaking(sessions, "no tool@$f with tool.Edit@$f & no tool@$f with tool.Write@$f") == 0


def test_agents_that_collide():
    alignment = split("mast.jsonl", {"run": "run", "actor": "actor", "name": "name", "failed": "failed"}, "alignment")
    counted = {
        group: (
            len(runs),
            runs_with(runs, "model.plan -> ... -> model.plan"),
            runs_with(runs, "agent.WebSurfer{6,}"),
            statistics.median(len(list(run.steps())) for run in runs),
        )
        for group, runs in alignment.items()
    }
    assert counted == {"misaligned": (93, 66, 52, 24), "aligned": (65, 9, 9, 7)}


def test_acting_without_asking():
    runs = corpus("tau-bench.jsonl", AIRLINE)
    assert breaking(runs, UNASKED) == 79
    by_model = split("tau-bench.jsonl", AIRLINE, "model")
    assert {group: breaking(each, UNASKED) for group, each in by_model.items()} == {
        "gpt-4o": 35,
        "claude-3.5-sonnet": 44,
    }
    broken = set(runs.check(UNASKED)["trace"])
    outcomes = {
        json.loads(line)["run"]: json.loads(line)["outcome"]
        for line in (ASSETS / "tau-bench.jsonl").open()
        if '"outcome"' in line
    }
    passing = (
        [outcomes[run] == "pass" for run in broken],
        [outcomes[run] == "pass" for run in outcomes if run not in broken],
    )
    assert [round(100 * sum(each) / len(each)) for each in passing] == [20, 50]


def test_a_new_version_changes_how_runs_start():
    by_model = split("tau-bench.jsonl", AIRLINE, "model")
    asks = {group: round(100 * runs.conformance("human -> model -> human -> ...")) for group, runs in by_model.items()}
    looks = {
        group: round(100 * runs.conformance("human -> model -> tool.get_reservation_details -> ..."))
        for group, runs in by_model.items()
    }
    assert asks == {"gpt-4o": 99, "claude-3.5-sonnet": 64}
    assert looks == {"gpt-4o": 1, "claude-3.5-sonnet": 34}


def test_the_airline_design_on_the_home_page():
    runs = corpus("tau-bench.jsonl", AIRLINE)
    assert (
        runs.conformance("(human -> model -> (tool -> model)*)+ -> (human | tool.transfer_to_human_agents)") == 0.9875
    )
