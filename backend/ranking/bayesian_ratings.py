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


def bayesian_ratings(data, ranking_classes=3, prior_alpha=1, prior_beta=1):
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

    wins = np.zeros(n) + prior_alpha
    total = np.zeros(n) + prior_alpha + prior_beta

    for (p1, p2, difficult) in comparisons:
        i, j = task_index[p1], task_index[p2]
        if difficult == p1:
            wins[i] += 1
        elif difficult == p2:
            wins[j] += 1
        total[i] += 1
        total[j] += 1

    z = 1.96
    scores = np.zeros(n)
    for i in range(n):
        p = wins[i] / total[i]
        scores[i] = (p + z*z/(2*total[i]) - z * math.sqrt((p*(1-p) + z*z/(4*total[i]))/total[i])) / (1 + z*z/total[i])

    min_score = np.min(scores)
    adjusted_scores = scores - min_score + 1e-6
    normalized_scores = adjusted_scores / np.sum(adjusted_scores)

    class_of = dict(zip(task_ids, difficulty_classes(normalized_scores, ranking_classes)))
    results = []
    for task, score in zip(task_ids, normalized_scores):
        difficulty = int(class_of[task])
        results.append({"id": task, "score": float(score), "difficulty": difficulty})

    return results

if __name__ == "__main__":
    # Comparisons are read from stdin as a JSON array of
    # {"task_1_id", "task_2_id", "difficult_task_id"} objects.
    # Optional argv[1]: number of difficulty classes (default 3).
    input_data = json.load(sys.stdin)
    ranking_classes = int(sys.argv[1]) if len(sys.argv) > 1 else 3
    result = bayesian_ratings(input_data, ranking_classes)
    print(json.dumps(result))
