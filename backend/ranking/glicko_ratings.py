import json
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
import math
import sys

def glicko_ratings(data, ranking_classes=3, initial_rating=1500, initial_rd=350):
   
    task_ids = set()
    comparisons = []
    for entry in data:
        p1, p2, difficult = entry["task_1_id"], entry["task_2_id"], entry["difficult_task_id"]
        task_ids.update([p1, p2])
        comparisons.append((p1, p2, difficult))

    task_ids = sorted(task_ids)  # fixed order so results are repeatable
    n = len(task_ids)
    task_index = {task: idx for idx, task in enumerate(task_ids)}

    ratings = np.ones(n) * initial_rating
    rds = np.ones(n) * initial_rd

    q = math.log(10) / 400

    def g(rd):
        return 1 / math.sqrt(1 + (3 * q**2 * rd**2) / (math.pi**2))

    def expected_score(rating_a, rating_b, rd_b):
        return 1 / (1 + 10 ** (-g(rd_b) * (rating_a - rating_b) / 400))

    for (p1, p2, difficult) in comparisons:
        i, j = task_index[p1], task_index[p2]

        g_rd_i = g(rds[i])
        g_rd_j = g(rds[j])

        e_i = expected_score(ratings[i], ratings[j], rds[j])
        e_j = expected_score(ratings[j], ratings[i], rds[i])

        d2_i = 1 / (q**2 * g_rd_j**2 * e_i * (1 - e_i))
        d2_j = 1 / (q**2 * g_rd_i**2 * e_j * (1 - e_j))

        if difficult == p1:  
            ratings[i] += q / ((1 / rds[i]**2) + (1 / d2_i)) * g_rd_j * (1 - e_i)
            ratings[j] += q / ((1 / rds[j]**2) + (1 / d2_j)) * g_rd_i * (0 - e_j)
        elif difficult == p2:  
            ratings[i] += q / ((1 / rds[i]**2) + (1 / d2_i)) * g_rd_j * (0 - e_i)
            ratings[j] += q / ((1 / rds[j]**2) + (1 / d2_j)) * g_rd_i * (1 - e_j)

        rds[i] = math.sqrt(1 / ((1 / rds[i]**2) + (1 / d2_i)))
        rds[j] = math.sqrt(1 / ((1 / rds[j]**2) + (1 / d2_j)))

    min_rating = np.min(ratings)
    adjusted_ratings = ratings - min_rating + 1  
    scores = adjusted_ratings / np.sum(adjusted_ratings)

    class_of = dict(zip(task_ids, difficulty_classes(scores, ranking_classes)))
    results = []
    for task, score, rating, rd in zip(task_ids, scores, ratings, rds):
        difficulty = int(class_of[task])
        results.append({
            "id": task,
            "score": float(score),
            "difficulty": difficulty
        })

    return results

if __name__ == "__main__":
    import sys

    # Comparisons are read from stdin as a JSON array of
    # {"task_1_id", "task_2_id", "difficult_task_id"} objects.
    # Optional argv[1]: number of difficulty classes (default 3).
    input_data = json.load(sys.stdin)
    ranking_classes = int(sys.argv[1]) if len(sys.argv) > 1 else 3
    result = glicko_ratings(input_data, ranking_classes)
    print(json.dumps(result))
