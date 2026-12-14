import json
import subprocess
import sys

import numpy as np
import pytest
from conftest import ALGORITHMS, RANKING_DIR, comparison, ladder, load

IDS = [f"t{i}" for i in range(9)]


# ---------------------------------------------------------------- all scripts


def test_every_script_in_the_folder_is_tested():
    """A new ranking script must be added to ALGORITHMS in conftest.py."""
    assert set(ALGORITHMS) == {p.name for p in RANKING_DIR.glob("*.py")}


def test_output_has_one_entry_per_task_sorted_by_id(algorithm):
    _, _, rank = algorithm
    result = rank(ladder(IDS), 3)
    assert [r["id"] for r in result] == sorted(IDS)
    for r in result:
        assert set(r) == {"id", "score", "difficulty"}
        assert isinstance(r["score"], float) and np.isfinite(r["score"])
        assert isinstance(r["difficulty"], int)


def test_consistent_answers_give_the_true_order(algorithm):
    name, _, rank = algorithm
    result = {r["id"]: r for r in rank(ladder(IDS), 3)}
    scores = [result[i]["score"] for i in IDS]
    if name == "elo_ratings.py":
        # Elo depends on the order of the games, so only check the ends.
        assert scores[0] == min(scores) and scores[-1] == max(scores)
    else:
        assert scores == sorted(scores), f"{name} did not order the ladder"
    assert [result[i]["difficulty"] for i in IDS] == [0, 0, 0, 1, 1, 1, 2, 2, 2]


@pytest.mark.parametrize("classes", [2, 4, 5, 10])
def test_class_count_is_respected_with_near_equal_sizes(algorithm, classes):
    _, _, rank = algorithm
    ids = [f"t{i:02d}" for i in range(23)]
    result = rank(ladder(ids, rounds=1), classes)
    sizes = np.bincount([r["difficulty"] for r in result], minlength=classes)
    assert len(sizes) == classes
    assert sizes.max() - sizes.min() <= 1


def test_results_are_repeatable(algorithm):
    _, _, rank = algorithm
    data = ladder(IDS, rounds=2)
    assert rank(data, 3) == rank(list(data), 3)


def test_empty_input_gives_empty_output(algorithm):
    _, _, rank = algorithm
    assert rank([], 3) == []


def test_fewer_tasks_than_classes(algorithm):
    _, _, rank = algorithm
    result = rank([comparison("a", "b")], 5)
    by_id = {r["id"]: r["difficulty"] for r in result}
    assert by_id["a"] < by_id["b"]
    assert all(0 <= d < 5 for d in by_id.values())


def test_command_line_contract(algorithm):
    """The API sends JSON on stdin and the class count as argv[1]."""
    script, _, rank = algorithm
    data = ladder(IDS)
    proc = subprocess.run(
        [sys.executable, str(RANKING_DIR / script), "4"],
        input=json.dumps(data),
        capture_output=True,
        text=True,
        check=True,
    )
    assert json.loads(proc.stdout) == json.loads(json.dumps(rank(data, 4)))


def test_command_line_defaults_to_three_classes(algorithm):
    script, _, _ = algorithm
    proc = subprocess.run(
        [sys.executable, str(RANKING_DIR / script)],
        input=json.dumps(ladder(IDS)),
        capture_output=True,
        text=True,
        check=True,
    )
    assert {r["difficulty"] for r in json.loads(proc.stdout)} == {0, 1, 2}


# ------------------------------------------------------- difficulty_classes()


@pytest.mark.parametrize("script", sorted(ALGORITHMS))
def test_difficulty_classes_is_the_same_rank_split_everywhere(script):
    split = load(script).difficulty_classes
    assert split(np.array([0.9, 0.1, 0.5, 0.3, 0.7, 0.2]), 3).tolist() == [2, 0, 1, 1, 2, 0]
    # Ties keep input order, so equal scores still split evenly.
    assert split(np.zeros(6), 3).tolist() == [0, 0, 1, 1, 2, 2]
    assert split(np.array([1.0]), 3).tolist() == [0]


# --------------------------------------------------------------- per script


def test_win_rate_is_wins_divided_by_comparisons():
    rank = load("win_rate_ratings.py").win_rate_ratings
    data = [comparison("a", "b"), comparison("a", "b"), comparison("b", "a"), comparison("c", "a")]
    scores = {r["id"]: r["score"] for r in rank(data, 3)}
    # a: 2 wins in 4, b: 2 wins in 3, c: 0 wins in 1
    assert scores == pytest.approx({"a": 0.5, "b": 2 / 3, "c": 0.0})


def test_bradley_terry_is_the_regularised_maximum_likelihood_fit():
    module = load("bradley_terry_ranking.py")
    data = [comparison("a", "b")] * 3 + [comparison("b", "a")] + [comparison("b", "c")] * 2 + [comparison("a", "c")]
    result = module.bradley_terry_ratings(data, 3)
    s = np.array([r["score"] for r in result])
    assert s.sum() == pytest.approx(1.0)

    # At the fit, each task satisfies (W_i + 1) = s_i * (sum_j n_ij/(s_i+s_j) + 2/(s_i+1))
    # for the unnormalised scores; check it on a rescaled copy.
    ids = [r["id"] for r in result]
    idx = {t: i for i, t in enumerate(ids)}
    wins = np.zeros(3)
    n = np.zeros((3, 3))
    for c in data:
        i, j = idx[c["task_1_id"]], idx[c["task_2_id"]]
        n[i, j] += 1
        n[j, i] += 1
        wins[idx[c["difficult_task_id"]]] += 1

    def residual(scale):
        p = s * scale
        rhs = p * ((n / (p[:, None] + p[None, :])).sum(axis=1) + 2 / (p + 1))
        return np.abs(rhs - (wins + 1)).max()

    best = min(residual(x) for x in np.linspace(0.5, 10, 2000))
    assert best < 0.01


def test_bradley_terry_gives_equal_scores_for_balanced_answers():
    rank = load("bradley_terry_ranking.py").bradley_terry_ratings
    data = [comparison("a", "b"), comparison("b", "a"), comparison("b", "c"), comparison("c", "b")]
    data += [comparison("a", "c"), comparison("c", "a")]
    scores = [r["score"] for r in rank(data, 3)]
    assert scores == pytest.approx([1 / 3] * 3)


def test_bradley_terry_ignores_answers_outside_the_pair():
    rank = load("bradley_terry_ranking.py").bradley_terry_ratings
    clean = [comparison("a", "b")]
    noisy = clean + [{"task_1_id": "a", "task_2_id": "b", "difficult_task_id": "zzz"}]
    assert rank(noisy, 2) == rank(clean, 2)


def test_bayesian_prefers_more_evidence():
    rank = load("bayesian_ratings.py").bayesian_ratings
    # x won 1 of 1, y won 9 of 10: the lower bound is higher for y.
    data = [comparison("o1", "x")] + [comparison("o2", "y")] * 9 + [comparison("y", "o2")]
    scores = {r["id"]: r["score"] for r in rank(data, 3)}
    assert scores["y"] > scores["x"]
