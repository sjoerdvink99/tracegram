import io
import json
import threading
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
