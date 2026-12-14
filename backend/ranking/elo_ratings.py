import json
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

def elo_ratings(data, ranking_classes=3, k_factor=32, initial_rating=1000):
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

    ratings = np.ones(n) * initial_rating

    for (p1, p2, difficult) in comparisons:
        i, j = task_index[p1], task_index[p2]

        expected_i = 1 / (1 + 10 ** ((ratings[j] - ratings[i]) / 400))
        expected_j = 1 / (1 + 10 ** ((ratings[i] - ratings[j]) / 400))

        if difficult == p1:
            ratings[i] += k_factor * (1 - expected_i)
            ratings[j] += k_factor * (0 - expected_j)
        elif difficult == p2:
            ratings[i] += k_factor * (0 - expected_i)
            ratings[j] += k_factor * (1 - expected_j)

    min_rating = np.min(ratings)
    adjusted_ratings = ratings - min_rating + 1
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
    result = elo_ratings(input_data, ranking_classes)
    print(json.dumps(result))
