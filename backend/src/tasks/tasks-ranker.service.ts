import { Injectable, Logger } from "@nestjs/common";
import { spawn } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { RANKING_ALGORITHM_FILES } from "src/common/constants";

export interface Comparison {
  task_1_id: string;
  task_2_id: string;
  difficult_task_id: string;
}

export interface TaskRanking {
  id: string;
  score: number;
  difficulty: number | null;
}

// Default: backend/ranking (this file lives in src/tasks or dist/tasks).
const RANKING_DIR = path.resolve(process.env.RANKING_DIR || path.join(__dirname, "..", "..", "ranking"));
const PYTHON_BIN = process.env.PYTHON_BIN || "python3";
const TIMEOUT_MS = 120_000;

@Injectable()
export class TaskRankerService {
  private readonly logger = new Logger(TaskRankerService.name);

  /**
   * Runs one of the whitelisted ranking scripts. Comparisons are sent on stdin
   * (no size limit, unlike command-line arguments). Resolves to null on failure.
   */
  rankTasks(comparisons: Comparison[], algorithm: string, classes = 3): Promise<TaskRanking[] | null> {
    if (!RANKING_ALGORITHM_FILES.includes(algorithm)) {
      return Promise.resolve(null);
    }
    const scriptPath = path.join(RANKING_DIR, algorithm);

    return new Promise((resolve) => {
      const child = spawn(PYTHON_BIN, [scriptPath, String(classes)], {
        stdio: ["pipe", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        this.logger.error(`Ranking script ${algorithm} timed out`);
        child.kill("SIGKILL");
      }, TIMEOUT_MS);

      child.stdout.on("data", (chunk) => (stdout += chunk));
      child.stderr.on("data", (chunk) => (stderr += chunk));
      child.on("error", (err) => {
        clearTimeout(timer);
        this.logger.error(`Could not start ${PYTHON_BIN}: ${err.message}`);
        resolve(null);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code !== 0) {
          this.logger.error(`Ranking script ${algorithm} exited with code ${code}: ${stderr.trim()}`);
          return resolve(null);
        }
        try {
          resolve(JSON.parse(stdout));
        } catch {
          this.logger.error(`Ranking script ${algorithm} returned invalid JSON`);
          resolve(null);
        }
      });

      child.stdin.on("error", () => undefined);
      child.stdin.end(JSON.stringify(comparisons));
    });
  }

  /** Algorithms from the whitelist whose script file is present. */
  getAvailableAlgorithms(): string[] {
    return RANKING_ALGORITHM_FILES.filter((file) => fs.existsSync(path.join(RANKING_DIR, file)));
  }
}
