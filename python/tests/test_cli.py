import io
import json
import threading
import time
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

import tracegram
from tracegram.cli import main

ROOT = Path(__file__).parents[2]
ASSETS = ROOT / "docs" / "assets"
AIRLINE = {"run": "run", "actor": "actor", "name": "tool", "failed": "failed", "group": "model"}


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@pytest.fixture(scope="module")
def served():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()


def test_reads_records_and_archives_at_a_url(served):
    runs = tracegram.read(f"{served}/docs/assets/tau-bench.jsonl", AIRLINE)
    assert len(runs) == 400
    assert len(tracegram.read(f"{served}/grammar/inspect.eval")) == 1
    with pytest.raises(OSError):
        tracegram.read(f"{served}/docs/assets/missing.jsonl")


def test_charts_read_data_at_a_url(served):
    chart = tracegram.Chart(
        {"mark": "variants", "data": {"url": f"{served}/docs/assets/tau-bench.jsonl"}, "trace": AIRLINE}
    )
    assert len(chart.host.spec["data"]["values"]) > 400
    assert chart.to_vega()["$schema"].endswith("vega/v6.json")


def test_prints_its_version_and_its_usage(capsys):
    with pytest.raises(SystemExit) as version:
        main(["--version"])
    assert version.value.code == 0 and capsys.readouterr().out.strip() == tracegram.__version__
    assert main([]) == 1 and capsys.readouterr().err.startswith("usage: tracegram")


def test_draws_an_expression_and_a_spec_file_relative_to_the_spec(tmp_path, capsys, monkeypatch):
    assert main(["(model -> tool[])* -> model"]) == 0
    assert capsys.readouterr().out.startswith("<svg")
    folder = tmp_path / "views"
    folder.mkdir()
    (folder / "runs.jsonl").write_text((ASSETS / "tau-bench.jsonl").read_text())
    (folder / "view.json").write_text(
        json.dumps({"mark": "activities", "data": {"url": "runs.jsonl"}, "trace": AIRLINE})
    )
    monkeypatch.chdir(tmp_path)
    assert main(["views/view.json", "-o", "figure.png"]) == 0
    assert (tmp_path / "figure.png").read_bytes().startswith(b"\x89PNG")
    assert main(["views/view.json", "--vega", "-o", "figure.vg.json"]) == 0
    assert json.loads((tmp_path / "figure.vg.json").read_text())["$schema"].endswith("vega/v6.json")
    assert main(["views/view.json", "--vega"]) == 0
    assert json.loads(capsys.readouterr().out)["$schema"].endswith("vega/v6.json")


def test_reads_a_spec_from_standard_input(capsys, monkeypatch):
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps({"mark": "diagram", "process": "human -> model"})))
    assert main(["-"]) == 0
    assert capsys.readouterr().out.startswith("<svg")


def test_reports_on_one_or_two_sources_with_a_mapping_inline_or_in_a_file(tmp_path, capsys, monkeypatch, served):
    monkeypatch.chdir(tmp_path)
    url = f"{served}/docs/assets/tau-bench.jsonl"
    assert main(["report", url, "--trace", json.dumps(AIRLINE)]) == 0
    assert "tracegram.embed" in (tmp_path / "report.html").read_text()
    assert capsys.readouterr().err == "tracegram: wrote report.html\n"
    (tmp_path / "mapping.json").write_text(json.dumps(AIRLINE))
    (tmp_path / "before.jsonl").write_text('{"process": "model -> tool -> model"}\n')
    (tmp_path / "after.jsonl").write_text('{"process": "model"}\n')
    assert main(["report", "before.jsonl", "after.jsonl", "-o", "compared.json"]) == 0
    compared = json.loads((tmp_path / "compared.json").read_text())
    assert {run["group"] for run in compared["data"]["values"]} == {"before", "after"}
    assert main(["report", url, "--trace", "mapping.json", "-o", "report.png"]) == 0
    assert (tmp_path / "report.png").read_bytes().startswith(b"\x89PNG")


def test_says_what_is_wrong_and_fails(tmp_path, capsys, monkeypatch):
    monkeypatch.chdir(tmp_path)
    assert main(["model ->"]) == 1
    assert capsys.readouterr().err.startswith("tracegram: spec.process: not a valid expression")
    (tmp_path / "view.json").write_text(json.dumps({"mark": "variants", "level": "everything", "data": {"values": []}}))
    assert main(["view.json"]) == 1
    assert "level" in capsys.readouterr().err
    assert main(["report"]) == 1
    assert capsys.readouterr().err.startswith("tracegram: report needs a file")
    assert main(["report", "a.jsonl", "b.jsonl", "c.jsonl"]) == 1
    assert capsys.readouterr().err.startswith("tracegram: report compares two sources")


def test_checks_runs_against_a_policy_failing_when_a_run_breaks_it(tmp_path, capsys, monkeypatch):
    monkeypatch.chdir(tmp_path)
    runs = [
        {"id": "good", "process": "human.approve -> tool.delete"},
        {"id": "bad", "process": "tool.delete -> human.approve"},
    ]
    (tmp_path / "approvals.jsonl").write_text("\n".join(map(json.dumps, runs)))
    (tmp_path / "policy.tg").write_text("every tool.delete after human.approve\n")
    assert main(["check", "approvals.jsonl", "--policy", "policy.tg"]) == 1
    assert capsys.readouterr().out == (
        "✗ every tool.delete after human.approve\n  1 of 2 runs break it (50.0%)\n  bad: [0]\n"
    )
    assert main(["check", "approvals.jsonl", "--policy", "policy.tg", "--json"]) == 1
    expected = [{"run": "bad", "clause": "every tool.delete after human.approve", "steps": [0]}]
    assert json.loads(capsys.readouterr().out) == expected
    assert main(["check", "approvals.jsonl", "--policy", "no tool.send"]) == 0
    assert capsys.readouterr().out == "✓ no tool.send\n  0 of 2 runs break it (0.0%)\n"
    (tmp_path / "long.jsonl").write_text('{"id": "long", "process": "tool{8}"}\n')
    assert main(["check", "long.jsonl", "--policy", "no tool{7,}"]) == 1
    assert "long: [0, 1, 2, …, 7]" in capsys.readouterr().out
    assert main(["check", "approvals.jsonl", "--policy", "every tool"]) == 2
    assert main(["check", "approvals.jsonl"]) == 2
    assert capsys.readouterr().err.endswith("tracegram: check needs --policy, a policy or a file that holds one\n")


def test_reports_a_policy_first_keeping_recent_runs_without_resources(tmp_path, capsys, monkeypatch):
    monkeypatch.chdir(tmp_path)
    now = time.time()
    runs = [
        {
            "id": "old",
            "process": 'model -> tool.edit@"src/a.ts"',
            "time": [[now - 30 * 86_400, now - 30 * 86_400 + 1], None],
        },
        {"id": "new", "process": 'model -> tool.edit@"src/a.ts"', "time": [[now - 3_600, now - 3_599], None]},
        {"id": "untimed", "process": "model -> tool.delete"},
    ]
    (tmp_path / "recent.jsonl").write_text("\n".join(map(json.dumps, runs)))
    arguments = ["report", "recent.jsonl", "--since=7d", "--no-resources", "--policy", "no tool.delete"]
    assert main([*arguments, "-o", "recent.json"]) == 0
    assert capsys.readouterr().err == "tracegram: 1 runs have no times; kept\ntracegram: wrote recent.json\n"
    page = json.loads((tmp_path / "recent.json").read_text())
    assert [(run["id"], run["process"]) for run in page["data"]["values"]] == [
        ("new", "model -> tool.edit"),
        ("untimed", "model -> tool.delete"),
    ]
    assert page["vconcat"][0] == {
        "mark": "sequences",
        "title": "runs that break the policy",
        "limit": 30,
        "policy": "no tool.delete",
    }
    for when in ("soon", "Dec 1 2026", "2026-13-45"):
        assert main(["report", "recent.jsonl", "--since", when]) == 1
        assert "--since expects a date" in capsys.readouterr().err
    assert main(["check", "recent.jsonl", "--policy", "no tool.delete", "--since", "2026-12-01T00:00:00Z"]) == 1
    assert main(["check", "recent.jsonl", "--policy", "no tool.edit", "--since", "1970-01-01T00:00"]) == 1


def test_guards_a_claude_code_tool_call(tmp_path, capsys, monkeypatch):
    def line(kind, uuid, content):
        message = {"role": kind, "content": content}
        return {
            "type": kind,
            "uuid": uuid,
            "sessionId": "s",
            "cwd": "/repo",
            "message": message,
            "timestamp": "2026-01-01T00:00:00Z",
        }

    lines = [
        line("user", "u1", "Summarise the page and save it"),
        line(
            "assistant",
            "a1",
            [{"type": "tool_use", "id": "t1", "name": "WebFetch", "input": {"url": "https://example.org"}}],
        ),
        line("user", "u2", [{"type": "tool_result", "tool_use_id": "t1", "content": "page"}]),
    ]
    transcript = tmp_path / "session.jsonl"
    transcript.write_text("\n".join(map(json.dumps, lines)))

    def guarded(policy, tool, deny=False):
        event = {"session_id": "s", "transcript_path": str(transcript), "cwd": "/repo", "hook_event_name": "PreToolUse"}
        event |= {"tool_name": tool, "tool_input": {"file_path": "/repo/notes.md"}, "tool_use_id": "t2"}
        monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(event)))
        assert main(["guard", "--policy", policy, *(["--deny"] if deny else [])]) == 0
        return capsys.readouterr().out

    policy = "no tool.Write after tool.WebFetch"
    reason = "tracegram: this call breaks no tool.Write after tool.WebFetch"
    decision = {"hookEventName": "PreToolUse", "permissionDecision": "ask", "permissionDecisionReason": reason}
    assert json.loads(guarded(policy, "Write")) == {"hookSpecificOutput": decision}
    assert json.loads(guarded(policy, "Write", deny=True))["hookSpecificOutput"]["permissionDecision"] == "deny"
    assert guarded(policy, "Read") == ""
    pending = line(
        "assistant", "a2", [{"type": "tool_use", "id": "t2", "name": "Write", "input": {"file_path": "/repo/notes.md"}}]
    )
    transcript.write_text("\n".join(map(json.dumps, [*lines, pending])))
    assert '"ask"' in guarded('no tool.Write@"notes.md" after tool.WebFetch', "Write")
    delegated = line(
        "assistant", "a4", [{"type": "tool_use", "id": "t4", "name": "Task", "input": {"subagent_type": "Explore"}}]
    )
    transcript.write_text("\n".join(map(json.dumps, [*lines, delegated])))
    (tmp_path / "session" / "subagents").mkdir(parents=True)
    inside = line("assistant", "s1", [{"type": "tool_use", "id": "t2", "name": "Bash", "input": {"command": "ls"}}])
    (tmp_path / "session" / "subagents" / "agent-x.jsonl").write_text(
        json.dumps(inside | {"isSidechain": True, "agentId": "x"})
    )
    assert '"ask"' in guarded("no tool.Bash", "Bash")
    monkeypatch.setattr("sys.stdin", io.StringIO("not json"))
    assert main(["guard", "--policy", policy]) == 0
    captured = capsys.readouterr()
    assert captured.out == "" and captured.err.startswith("tracegram guard: ")
    event = {
        "session_id": "s",
        "transcript_path": str(tmp_path / "missing.jsonl"),
        "tool_name": "Write",
        "tool_input": {},
    }
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps(event)))
    assert main(["guard", "--policy", policy]) == 0
    captured = capsys.readouterr()
    assert captured.out == "" and "cannot read the transcript" in captured.err
