import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { shuffleArray } from "src/common/utils";
import { PrismaService } from "src/prisma/prisma.service";
import { UpdateDifficultyDto } from "./dto/update-difficulty.dto";

/** Largest number of distinct pairs that n tasks can form. */
export const maxPairs = (taskCount: number) => (taskCount < 2 ? 0 : (taskCount * (taskCount - 1)) / 2);

/**
 * Picks `count` distinct random pairs of ids (capped at all possible pairs).
 * Small requests from a large pool are sampled directly, so memory use does
 * not grow with n²; otherwise all pairs are listed and shuffled.
 */
export function pickRandomPairs(ids: string[], count: number): [string, string][] {
  const n = ids.length;
  const want = Math.min(count, maxPairs(n));
  if (want * 2 <= maxPairs(n)) {
    const seen = new Set<number>();
    const pairs: [string, string][] = [];
    while (pairs.length < want) {
      const a = Math.floor(Math.random() * n);
      const b = Math.floor(Math.random() * n);
      if (a === b) continue;
      const [i, j] = a < b ? [a, b] : [b, a];
      const key = i * n + j;
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push([ids[i], ids[j]]);
    }
    return pairs;
  }
  const all: [string, string][] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) all.push([ids[i], ids[j]]);
  }
  return shuffleArray(all).slice(0, want);
}

@Injectable()
export class SurveyResponseService {
  /** Per-participation lock so two simultaneous logins don't both generate pairs. */
  private readonly generating = new Map<string, Promise<void>>();

  constructor(private prisma: PrismaService) {}

  /**
   * Creates `pairCount` distinct random task pairs for a participation, once.
   * Pairs are distinct and random; asks for more pairs than n·(n−1)/2 are capped.
   */
  async ensurePairs(participationId: string, taskIds: string[], pairCount: number) {
    const running = this.generating.get(participationId);
    if (running) return running;

    const job = (async () => {
      const existing = await this.prisma.surveyResponses.count({
        where: { surveyParticipation_id: participationId },
      });
      if (existing > 0) return;

      const ids = [...new Set(taskIds)].sort();
      if (ids.length < 2) {
        throw new ConflictException("This survey does not have enough tasks (at least 2 are needed)");
      }
      const chosen = pickRandomPairs(ids, pairCount);
      await this.prisma.surveyResponses.createMany({
        data: chosen.map(([task_1_id, task_2_id]) => ({
          surveyParticipation_id: participationId,
          task_1_id,
          task_2_id,
        })),
      });
    })();

    this.generating.set(participationId, job);
    try {
      await job;
    } finally {
      this.generating.delete(participationId);
    }
  }

  /**
   * Records the participant's answer for one pair. The answer must be one of
   * the pair's two tasks, and the pair must belong to the given access code.
   * Answering a pair again replaces the earlier answer; progress counts each
   * pair once.
   */
  async updateDifficulty({ accessCode, pairId, difficultTaskId }: UpdateDifficultyDto) {
    const pair = await this.prisma.surveyResponses.findUnique({ where: { id: pairId } });
    if (!pair) throw new NotFoundException("Pair not found");

    const participation = await this.prisma.surveyParticipations.findUnique({
      where: { id: pair.surveyParticipation_id },
    });
    if (!participation || participation.survey_access_code !== accessCode) {
      throw new ForbiddenException("This pair does not belong to your survey");
    }
    if (difficultTaskId !== pair.task_1_id && difficultTaskId !== pair.task_2_id) {
      throw new ConflictException("The chosen task is not part of this pair");
    }

    const updated = await this.prisma.surveyResponses.update({
      where: { id: pairId },
      data: { difficult_task_id: difficultTaskId },
    });
    const answered = await this.prisma.surveyResponses.count({
      where: { surveyParticipation_id: participation.id, difficult_task_id: { not: null } },
    });
    // Only ever raise the stored count: with parallel answers, a request that
    // counted earlier must not overwrite a newer, higher count.
    await this.prisma.surveyParticipations.updateMany({
      where: { id: participation.id, status: { lt: answered } },
      data: { status: answered },
    });

    return { id: updated.id, difficult_task_id: updated.difficult_task_id, answered };
  }
}
