import { RANKING_ALGORITHM_FILES } from "src/common/constants";
import { TaskRankerService } from "./tasks-ranker.service";

/**
 * Runs the real Python scripts (needs Python 3 with numpy, as in production;
 * set PYTHON_BIN to choose the interpreter). Checks the contract between the
 * API and the scripts: stdin/argv in, JSON with id/score/difficulty out.
 */
describe("TaskRankerService with the real ranking scripts", () => {
  const service = new TaskRankerService();
  const ids = ["t1", "t2", "t3", "t4", "t5", "t6"];
  // t6 is always the harder task, t1 always the easier one.
  const comparisons = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      for (let k = 0; k < 3; k++) comparisons.push({ task_1_id: ids[i], task_2_id: ids[j], difficult_task_id: ids[j] });
    }
  }

  it.each(RANKING_ALGORITHM_FILES)("%s returns a class for every task", async (algorithm) => {
    const result = await service.rankTasks(comparisons, algorithm, 3);
    expect(result).not.toBeNull();
    expect(result.map((r) => r.id).sort()).toEqual(ids);
    for (const r of result) {
      expect(typeof r.score).toBe("number");
      expect([0, 1, 2]).toContain(r.difficulty);
    }
    const byId = new Map(result.map((r) => [r.id, r.difficulty]));
    expect(byId.get("t1")).toBe(0);
    expect(byId.get("t6")).toBe(2);
    // Six tasks in three classes: two per class.
    expect([0, 1, 2].map((c) => result.filter((r) => r.difficulty === c).length)).toEqual([2, 2, 2]);
  }, 30_000);
});
