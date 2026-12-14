import json
import math
import sys

import numpy as np


def difficulty_classes(scores, ranking_classes):
    """Splits tasks into `ranking_classes` classes of near-equal size by score
    rank (0 = easiest). Tasks with equal scores keep their input order."""
    n = len(scores)
    order = np.argsort(scores, kind="stable")
    classes = np.empty(n, dtype=int)
    for rank, idx in enumerate(order):
        classes[idx] = rank * ranking_classes // n
    return classes


def trueskill_ratings(data, ranking_classes=3, initial_mu=25.0, initial_sigma=8.333):
    task_ids = set()
    comparisons = []
    for entry in data:
        p1, p2, difficult = entry["task_1_id"], entry["task_2_id"], entry["difficult_task_id"]
        task_ids.update([p1, p2])
        comparisons.append((p1, p2, difficult))

    task_ids = sorted(task_ids)  # fixed order so results are repeatable
    if not task_ids:
        return []
    n = len(task_ids)
    task_index = {task: idx for idx, task in enumerate(task_ids)}

    mu = np.ones(n) * initial_mu
    sigma = np.ones(n) * initial_sigma

    beta = 4.166
    tau = 0.083

    for (p1, p2, difficult) in comparisons:
        i, j = task_index[p1], task_index[p2]

        c = math.sqrt(2 * beta**2 + sigma[i]**2 + sigma[j]**2)

        expected_i = 1.0 / (1.0 + math.exp((mu[j] - mu[i]) / c))
        expected_j = 1.0 - expected_i

        if difficult == p1:
            mu[i] += (sigma[i]**2 / c) * (1 - expected_i)
            mu[j] += (sigma[j]**2 / c) * (0 - expected_j)
        elif difficult == p2:
            mu[i] += (sigma[i]**2 / c) * (0 - expected_i)
            mu[j] += (sigma[j]**2 / c) * (1 - expected_j)

        sigma[i] = math.sqrt(sigma[i]**2 * (1 - (sigma[i]**2 / c**2) * expected_i * (1 - expected_i)))
        sigma[j] = math.sqrt(sigma[j]**2 * (1 - (sigma[j]**2 / c**2) * expected_j * (1 - expected_j)))

        sigma[i] = math.sqrt(sigma[i]**2 + tau**2)
        sigma[j] = math.sqrt(sigma[j]**2 + tau**2)

    conservative_rating = mu - 3 * sigma

    min_rating = np.min(conservative_rating)
    adjusted_ratings = conservative_rating - min_rating + 1
    scores = adjusted_ratings / np.sum(adjusted_ratings)

    class_of = dict(zip(task_ids, difficulty_classes(scores, ranking_classes)))
    results = []
    for task, score in zip(task_ids, scores):
        difficulty = int(class_of[task])
        results.append({"id": task, "score": float(score), "difficulty": difficulty})

    return results

if __name__ == "__main__":
    # Comparisons are read from stdin as a JSON array of
    # {"task_1_id", "task_2_id", "difficult_task_id"} objects.
    # Optional argv[1]: number of difficulty classes (default 3).
    input_data = json.load(sys.stdin)
    ranking_classes = int(sys.argv[1]) if len(sys.argv) > 1 else 3
    result = trueskill_ratings(input_data, ranking_classes)
    print(json.dumps(result))
