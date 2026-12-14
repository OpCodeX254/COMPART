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

def bradley_terry_ratings(data, ranking_classes=3):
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

    # Bradley-Terry maximum likelihood with the standard MM iteration
    # (Hunter, 2004): p_i = W_i / sum_j n_ij / (p_i + p_j), where W_i is the
    # number of times task i was chosen as harder and n_ij the number of
    # comparisons between i and j. Each task also gets one virtual win and one
    # virtual loss against a task of average strength, so tasks that never (or
    # always) won still get a finite score.
    wins = np.zeros(n)
    pair_counts = {}  # (i, j) with i < j -> number of comparisons (sparse)
    for (p1, p2, difficult) in comparisons:
        i, j = task_index[p1], task_index[p2]
        if difficult not in (p1, p2) or i == j:
            continue
        key = (i, j) if i < j else (j, i)
        pair_counts[key] = pair_counts.get(key, 0) + 1
        wins[i if difficult == p1 else j] += 1

    if pair_counts:
        pairs = np.array(list(pair_counts.keys()), dtype=np.int64)
        counts = np.array(list(pair_counts.values()), dtype=float)
        pi, pj = pairs[:, 0], pairs[:, 1]
    else:
        pi = pj = np.zeros(0, dtype=np.int64)
        counts = np.zeros(0)

    scores = np.ones(n)
    for _ in range(10000):
        # sum_j n_ij / (s_i + s_j), computed over the compared pairs only
        share = counts / (scores[pi] + scores[pj])
        denom = np.bincount(pi, share, n) + np.bincount(pj, share, n) + 2.0 / (scores + 1.0)
        new_scores = (wins + 1.0) / denom
        if np.max(np.abs(new_scores - scores)) < 1e-10:
            scores = new_scores
            break
        scores = new_scores

    scores /= np.sum(scores)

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
    result = bradley_terry_ratings(input_data, ranking_classes)
    print(json.dumps(result))
