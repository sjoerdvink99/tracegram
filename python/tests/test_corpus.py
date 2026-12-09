from collections import Counter

import pytest

import tracegram

SPEC = "model -> (tool.read | tool.write!)? -> (model -> tool[1,2]){0,2} -> model"
RUNS = tracegram.sample(SPEC, 120, seed=5)
QUERIES = ["tool.write!", "model -> tool -> model", "tool[2]", "(model -> tool){2}"]


def test_samples_repeat_traces():
    assert len({str(run.process) for run in RUNS}) < len(RUNS) / 2


@pytest.mark.parametrize("level", tracegram.LEVELS)
def test_variants_count_each_run_once_at_its_abstraction(level):
    corpus = tracegram.Corpus(RUNS)
    expected = Counter(str(tracegram.abstract(run.process, level)) for run in RUNS)
    frame = corpus.variants(level)
    assert dict(zip(frame["process"], frame["runs"], strict=True)) == expected
    assert list(frame["runs"]) == sorted(frame["runs"], reverse=True)
    assert frame["share"].sum() == pytest.approx(1)


@pytest.mark.parametrize("query", QUERIES)
def test_where_and_conformance_agree_with_each_run(query):
    corpus = tracegram.Corpus(RUNS, name="sampled")
    kept = corpus.where(query)
    assert [run.id for run in kept] == [run.id for run in RUNS if tracegram.find(run, query)]
    assert kept.name == "sampled"
    assert corpus.conformance(query) == sum(tracegram.conforms(run, query) for run in RUNS) / len(RUNS)


def test_conformance_to_the_generating_spec_is_total():
    assert tracegram.Corpus(RUNS).conformance(SPEC) == 1


def test_find_lists_every_match_of_every_run():
    frame = tracegram.Corpus(RUNS[:10]).find("model -> tool")
    expected = [(run.id, hit.text) for run in RUNS[:10] for hit in tracegram.find(run, "model -> tool")]
    assert list(zip(frame["trace"], frame["match"], strict=True)) == expected


def test_check_lists_every_violation_and_conformance_reads_a_policy():
    corpus = tracegram.Corpus(["human.approve -> tool.delete", "tool.delete -> human.approve", "model"])
    policy = "every tool.delete after human.approve"
    frame = corpus.check(policy)
    assert list(zip(frame["trace"], frame["clause"], frame["steps"], strict=True)) == [("1", policy, (0,))]
    assert corpus.conformance(policy) == 2 / 3
    assert corpus.conformance(f"{policy} & no model") == 1 / 3


def test_select_keeps_the_corpus_order():
    corpus = tracegram.Corpus(RUNS)
    picked = [RUNS[7].id, RUNS[2].id, "missing"]
    assert [run.id for run in corpus.select(picked)] == [RUNS[2].id, RUNS[7].id]


def test_an_empty_corpus_is_well_defined():
    corpus = tracegram.Corpus([])
    assert len(corpus) == 0
    assert corpus.variants().empty
    assert corpus.conformance("model") == 0
    assert corpus.check("model").empty
    assert len(corpus.where("model")) == 0


def test_diff_measures_both_sides():
    before, after = tracegram.Corpus(RUNS[:60]), tracegram.Corpus(RUNS[60:])
    diff = tracegram.Diff(before, after, spec=SPEC, queries={"failed write": "tool.write!"}, labels=("old", "new"))
    metrics = diff.metrics().set_index("metric")
    assert metrics.loc["conforms to spec", "old"] == 1
    rate = len(before.where("tool.write!")) / len(before)
    assert metrics.loc["failed write", "old"] == pytest.approx(rate)
    assert metrics.loc["failed write", "delta"] == pytest.approx(metrics.loc["failed write", "new"] - rate)
    variants = diff.variants("actors")
    assert list(variants["delta"]) == sorted(variants["delta"], key=abs, reverse=True)
    assert variants["old"].sum() == pytest.approx(1) and variants["new"].sum() == pytest.approx(1)
