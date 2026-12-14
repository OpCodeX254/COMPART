import { EventEmitter } from "events";
import * as fs from "fs";

jest.mock("child_process", () => ({ spawn: jest.fn() }));
import { spawn } from "child_process";
import { TaskRankerService } from "./tasks-ranker.service";

/** A fake child process whose output and exit code the test controls. */
function fakeChild() {
  const child = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter;
    stderr: EventEmitter;
    stdin: EventEmitter & { end: jest.Mock };
    kill: jest.Mock;
  };
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.stdin = Object.assign(new EventEmitter(), { end: jest.fn() });
  child.kill = jest.fn();
  (spawn as jest.Mock).mockReturnValue(child);
  return child;
}

const comparisons = [{ task_1_id: "a", task_2_id: "b", difficult_task_id: "b" }];

describe("TaskRankerService", () => {
  const service = new TaskRankerService();

  beforeEach(() => (spawn as jest.Mock).mockReset());

  it("never runs a script outside the whitelist", async () => {
    expect(await service.rankTasks(comparisons, "../../etc/passwd")).toBeNull();
    expect(await service.rankTasks(comparisons, "rm -rf.py")).toBeNull();
    expect(spawn).not.toHaveBeenCalled();
  });

  it("runs the script with the class count and sends comparisons on stdin", async () => {
    const child = fakeChild();
    const promise = service.rankTasks(comparisons, "elo_ratings.py", 4);
    const [bin, args] = (spawn as jest.Mock).mock.calls[0];
    expect(typeof bin).toBe("string");
    expect(args[0]).toMatch(/ranking[\\/]elo_ratings\.py$/);
    expect(args[1]).toBe("4");
    expect(child.stdin.end).toHaveBeenCalledWith(JSON.stringify(comparisons));

    const output = [{ id: "b", score: 1, difficulty: 1 }];
    child.stdout.emit("data", JSON.stringify(output).slice(0, 5));
    child.stdout.emit("data", JSON.stringify(output).slice(5));
    child.emit("close", 0);
    expect(await promise).toEqual(output);
  });

  it("uses 3 classes by default", async () => {
    const child = fakeChild();
    const promise = service.rankTasks(comparisons, "elo_ratings.py");
    expect((spawn as jest.Mock).mock.calls[0][1][1]).toBe("3");
    child.emit("close", 1);
    await promise;
  });

  it("resolves null when the script exits with an error", async () => {
    const child = fakeChild();
    const promise = service.rankTasks(comparisons, "elo_ratings.py");
    child.stderr.emit("data", "Traceback ...");
    child.emit("close", 1);
    expect(await promise).toBeNull();
  });

  it("resolves null when the output is not JSON", async () => {
    const child = fakeChild();
    const promise = service.rankTasks(comparisons, "elo_ratings.py");
    child.stdout.emit("data", "not json");
    child.emit("close", 0);
    expect(await promise).toBeNull();
  });

  it("resolves null when Python cannot be started", async () => {
    const child = fakeChild();
    const promise = service.rankTasks(comparisons, "elo_ratings.py");
    child.emit("error", new Error("ENOENT"));
    expect(await promise).toBeNull();
  });

  it("kills a script that runs too long", async () => {
    jest.useFakeTimers();
    try {
      const child = fakeChild();
      const promise = service.rankTasks(comparisons, "elo_ratings.py");
      jest.advanceTimersByTime(120_000);
      expect(child.kill).toHaveBeenCalledWith("SIGKILL");
      child.emit("close", null);
      expect(await promise).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("ignores a closed stdin (script exited early)", async () => {
    const child = fakeChild();
    const promise = service.rankTasks(comparisons, "elo_ratings.py");
    expect(() => child.stdin.emit("error", new Error("EPIPE"))).not.toThrow();
    child.emit("close", 1);
    expect(await promise).toBeNull();
  });

  it("lists the whitelisted scripts that exist on disk", () => {
    expect(service.getAvailableAlgorithms()).toEqual([
      "bradley_terry_ranking.py",
      "bayesian_ratings.py",
      "elo_ratings.py",
      "glicko_ratings.py",
      "trueskill_ratings.py",
      "win_rate_ratings.py",
    ]);
    const exists = jest.spyOn(fs, "existsSync").mockImplementation((p) => String(p).endsWith("elo_ratings.py"));
    expect(service.getAvailableAlgorithms()).toEqual(["elo_ratings.py"]);
    exists.mockRestore();
  });
});
