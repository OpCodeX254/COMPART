import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";
import { appConfig } from "src/app-config/app-config";
import { assertObjectId, chunk, inChunks } from "src/common/utils";
import { PrismaService } from "src/prisma/prisma.service";
import { CreateTasksSetDto } from "./dto/create-task-set.dto";
import { CreateTaskDto } from "./dto/create-task.dto";
import { RankTaskSetDto } from "./dto/rank-task.dto";
import { TaskRankerService } from "./tasks-ranker.service";

const SCORE_WORDS: Record<string, number> = { easy: 0, medium: 1, hard: 2 };

/** Accepts 0/1/2 or easy/medium/hard. Returns null for anything else. */
function parseScore(value: unknown): number | null {
  const text = String(value ?? "").trim().toLowerCase();
  if (text in SCORE_WORDS) return SCORE_WORDS[text];
  return ["0", "1", "2"].includes(text) ? Number(text) : null;
}

@Injectable()
export class TasksService {
  constructor(
    private prisma: PrismaService,
    private readonly taskRankerService: TaskRankerService,
  ) {}

  private async assertTaskSetExists(taskSetId: string) {
    assertObjectId(taskSetId, "task set id");
    const set = await this.prisma.taskSets.findUnique({ where: { id: taskSetId } });
    if (!set) throw new NotFoundException("Task set not found");
    return set;
  }

  async create(dto: CreateTaskDto, uploader_user_id: string) {
    if (dto.taskSet_id) await this.assertTaskSetExists(dto.taskSet_id);
    return this.prisma.tasks.create({
      data: {
        taskSet_id: dto.taskSet_id ?? null,
        description: dto.description.trim(),
        solution: dto.solution,
        initial_score: dto.initial_score,
        ranked_score: null,
        uploader_user_id,
      },
    });
  }

  createTasksSet(dto: CreateTasksSetDto, uploader_user_id: string) {
    return this.prisma.taskSets.create({
      data: { name: dto.name.trim(), uploader_user_id },
    });
  }

  /**
   * Imports CSV rows (description, solution, initial_score) into a task set.
   * Invalid rows are skipped and reported; valid rows are all inserted.
   */
  async bulkUploadToTaskSet(rows: Record<string, string>[], taskSet_id: string, uploader_user_id: string) {
    await this.assertTaskSetExists(taskSet_id);

    const skipped: { row: number; reason: string }[] = [];
    const data = [];
    rows.forEach((row, index) => {
      const rowNumber = index + 2; // +1 for header, +1 for 1-based numbering
      const description = row.description?.trim();
      // Keep the solution as written (indentation matters in code); trim only to test emptiness.
      const solution = row.solution?.trim() ? row.solution : "";
      const score = parseScore(row.initial_score);
      if (!description || !solution) {
        skipped.push({ row: rowNumber, reason: "description and solution are required" });
      } else if (score === null) {
        skipped.push({ row: rowNumber, reason: "initial_score must be 0, 1, 2, easy, medium or hard" });
      } else {
        data.push({
          description,
          solution,
          initial_score: score,
          ranked_score: null,
          taskSet_id,
          uploader_user_id,
        });
      }
    });

    if (data.length === 0) {
      throw new BadRequestException({
        message: "No valid rows found. Expected columns: description, solution, initial_score",
        skipped,
      });
    }
    let count = 0;
    for (const batch of chunk(data, 1000)) {
      count += (await this.prisma.tasks.createMany({ data: batch })).count;
    }
    return { created: count, skipped };
  }

  findAll(taskSetId?: string) {
    if (taskSetId) assertObjectId(taskSetId, "task set id");
    return this.prisma.tasks.findMany({
      where: taskSetId ? { taskSet_id: taskSetId } : undefined,
      orderBy: { createdAt: "asc" },
    });
  }

  findAllTaskSets() {
    return this.prisma.taskSets.findMany({ orderBy: { createdAt: "asc" } });
  }

  async findOne(id: string) {
    assertObjectId(id, "task id");
    const task = await this.prisma.tasks.findUnique({ where: { id } });
    if (!task) throw new NotFoundException("Task not found");
    return task;
  }

  async findOneTaskSet(id: string) {
    const taskSet = await this.assertTaskSetExists(id);
    const taskCount = await this.prisma.tasks.count({ where: { taskSet_id: id } });
    return { ...taskSet, taskCount };
  }

  findTaskSetNames(ids: string[]) {
    return inChunks(ids, (batch) =>
      this.prisma.taskSets.findMany({ where: { id: { in: batch } }, select: { id: true, name: true } }),
    );
  }

  /**
   * Runs a ranking algorithm on answered survey pairs and stores each task's
   * resulting difficulty class in `ranked_score`.
   */
  async updateTaskRank(dto: RankTaskSetDto) {
    const algorithm = dto.algorithm ?? appConfig.defaultRankingAlgorithm;
    let classes = appConfig.defaultClasses;
    let participationIds: string[] | null = null;

    if (dto.surveyId) {
      dto.surveyId = dto.surveyId.toLowerCase(); // ids are stored in lower case
      const survey = await this.prisma.surveys.findUnique({ where: { id: dto.surveyId } });
      if (!survey) throw new NotFoundException("Survey not found");
      classes = survey.classes;
      const participations = await this.prisma.surveyParticipations.findMany({
        where: { survey_id: dto.surveyId },
        select: { id: true },
      });
      participationIds = participations.map((p) => p.id);
    }

    const select = { task_1_id: true, task_2_id: true, difficult_task_id: true } as const;
    const comparisons = participationIds
      ? await inChunks(participationIds, (batch) =>
          this.prisma.surveyResponses.findMany({
            where: { difficult_task_id: { not: null }, surveyParticipation_id: { in: batch } },
            select,
          }),
        )
      : await this.prisma.surveyResponses.findMany({ where: { difficult_task_id: { not: null } }, select });
    if (comparisons.length === 0) {
      throw new BadRequestException("There are no answered survey pairs to rank yet");
    }

    const rankings = await this.taskRankerService.rankTasks(comparisons, algorithm, classes);
    if (!rankings) {
      throw new InternalServerErrorException(
        "The ranking algorithm failed. Check that Python 3 and numpy are installed (see server logs).",
      );
    }

    // One updateMany per class and batch of ids, instead of one update per task.
    const idsByClass = new Map<number | null, string[]>();
    for (const r of rankings) {
      const list = idsByClass.get(r.difficulty) ?? [];
      list.push(r.id);
      idsByClass.set(r.difficulty, list);
    }
    let rankedTasks = 0;
    for (const [difficulty, ids] of idsByClass) {
      for (const batch of chunk(ids, 500)) {
        const { count } = await this.prisma.tasks.updateMany({
          where: { id: { in: batch } },
          data: { ranked_score: difficulty },
        });
        rankedTasks += count;
      }
    }

    return {
      success: true,
      message: "Task ranking completed successfully",
      algorithm,
      classes,
      comparisons: comparisons.length,
      rankedTasks,
    };
  }

  async remove(id: string) {
    const task = await this.findOne(id);
    // Removing a task from a survey that is running would leave participants
    // unable to finish, so tasks of a task set used by a survey are kept.
    const used =
      (task.taskSet_id &&
        (await this.prisma.surveys.count({ where: { taskSet_ids: { has: task.taskSet_id } } }))) ||
      (await this.prisma.surveyResponses.count({
        where: { OR: [{ task_1_id: id }, { task_2_id: id }] },
      }));
    if (used) {
      throw new ConflictException("This task is used in a survey. Delete the survey first.");
    }
    return this.prisma.tasks.delete({ where: { id } });
  }

  getRankingAlgorithms() {
    return this.taskRankerService.getAvailableAlgorithms();
  }
}
