import importlib.util
import pathlib

import pytest

RANKING_DIR = pathlib.Path(__file__).resolve().parent.parent

# script file -> name of its ranking function
ALGORITHMS = {
    "bradley_terry_ranking.py": "bradley_terry_ratings",
    "bayesian_ratings.py": "bayesian_ratings",
    "elo_ratings.py": "elo_ratings",
    "glicko_ratings.py": "glicko_ratings",
    "trueskill_ratings.py": "trueskill_ratings",
    "win_rate_ratings.py": "win_rate_ratings",
}


def load(script):
    """Imports a ranking script as a module (the scripts are not a package)."""
    spec = importlib.util.spec_from_file_location(script[:-3], RANKING_DIR / script)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture(params=sorted(ALGORITHMS), ids=lambda s: s[:-3])
def algorithm(request):
    """(script name, module, ranking function) for each ranking script."""
    module = load(request.param)
    return request.param, module, getattr(module, ALGORITHMS[request.param])


def comparison(easier, harder, first=None):
    """One answered pair; `first` decides which task is listed as task_1."""
    a, b = (easier, harder) if first in (None, easier) else (harder, easier)
    return {"task_1_id": a, "task_2_id": b, "difficult_task_id": harder}


def ladder(ids, rounds=3):
    """Every pair compared `rounds` times; later ids are always harder."""
    data = []
    for i, easier in enumerate(ids):
        for harder in ids[i + 1:]:
            for r in range(rounds):
                data.append(comparison(easier, harder, first=easier if r % 2 else harder))
    return data
