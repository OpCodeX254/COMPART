import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { randomUUID } from "crypto";
import { appConfig } from "src/app-config/app-config";
import { assertObjectId, chunk, inChunks, mapLimited, shuffleArray } from "src/common/utils";
import { PrismaService } from "src/prisma/prisma.service";
import { TasksService } from "src/tasks/tasks.service";
import { CreateSurveyDto } from "./dto/create-survey.dto";
import { FilterSurveyDto } from "./dto/filter-survey.dto";
import { ValidateSurveyDto } from "./dto/validate-survey.dto";
import { MailService } from "./mail.service";
import { maxPairs, SurveyResponseService } from "./survey-responses.service";

const TASK_FIELDS = { id: true, description: true, solution: true } as const;

@Injectable()
export class SurveysService {
  private readonly logger = new Logger(SurveysService.name);
  private readonly inviting = new Map<string, Promise<{ invitedParticipants: number; emailsSent: boolean }>>();

  constructor(
    private prisma: PrismaService,
    private mailService: MailService,
    private surveyResponseService: SurveyResponseService,
    private taskService: TasksService,
  ) {}

  /**
   * Creates a survey and an access code for every registered participant.
   * Invitations are emailed in the background when email is configured;
   * otherwise admins share the codes from GET /surveys/:id/participants.
   */
  async create(dto: CreateSurveyDto, createdById: string) {
    const classes = dto.classes ?? appConfig.defaultClasses;
    const pairPerSurvey = dto.pairPerSurvey ?? appConfig.defaultPairsPerSurvey;
    const taskSetIds = [...new Set(dto.taskSet_ids.map((id) => id.toLowerCase()))];
    const sets = await this.prisma.taskSets.count({ where: { id: { in: taskSetIds } } });
    if (sets !== taskSetIds.length) throw new NotFoundException("One or more task sets do not exist");

    const taskCount = await this.prisma.tasks.count({ where: { taskSet_id: { in: taskSetIds } } });
    if (taskCount < 2) {
      throw new BadRequestException("The selected task sets need at least 2 tasks in total");
    }
    if (pairPerSurvey > maxPairs(taskCount)) {
      throw new BadRequestException(
        `${taskCount} tasks can form at most ${maxPairs(taskCount)} different pairs; ` +
          `lower "pairs per participant" or add more tasks`,
      );
    }

    const participants = await this.prisma.participants.findMany({ select: { id: true, email: true } });

    const survey = await this.prisma.surveys.create({
      data: {
        name: dto.name.trim(),
        taskSet_ids: taskSetIds,
        classes,
        pairsPerSurvey: pairPerSurvey,
        created_by: createdById,
      },
    });

    const invitedParticipants = await this.invite(survey, participants);

    return {
      ...survey,
      invitedParticipants,
      emailsSent: this.mailService.isConfigured,
    };
  }

  /**
   * Gives each participant an access code for the survey and, when email is
   * configured, sends the invitations in the background (failures are logged).
   */
  private async invite(
    survey: { id: string; name: string },
    participants: { id: string; email: string }[],
  ) {
    const invitations = participants.map((p) => ({
      survey_id: survey.id,
      participant_id: p.id,
      survey_access_code: randomUUID(),
      email: p.email,
    }));
    if (invitations.length) {
      await this.prisma.surveyParticipations.createMany({
        data: invitations.map(({ email, ...rest }) => rest),
      });
    }
    if (this.mailService.isConfigured && invitations.length) {
      // Sent in the background, a few at a time (sendInvitation never throws).
      mapLimited(invitations, 5, (i) =>
        this.mailService.sendInvitation({
          to: i.email,
          surveyName: survey.name,
          surveyAccessCode: i.survey_access_code,
        }),
      ).then((results) => {
        const sent = results.filter(Boolean).length;
        this.logger.log(`Survey "${survey.name}": ${sent}/${invitations.length} invitations sent`);
      }).catch((err) => this.logger.error(`Sending invitations for "${survey.name}" failed: ${err}`));
    }
    return invitations.length;
  }

  /** Adds participants registered after the survey was created. */
  async inviteNewParticipants(id: string) {
    // One run per survey at a time, so a double click can't add people twice.
    const running = this.inviting.get(id);
    if (running) {
      await running.catch(() => undefined);
      return { invitedParticipants: 0, emailsSent: this.mailService.isConfigured };
    }
    const job = this.addMissingParticipants(id);
    this.inviting.set(id, job);
    try {
      return await job;
    } finally {
      this.inviting.delete(id);
    }
  }

  private async addMissingParticipants(id: string) {
    const survey = await this.findOne(id);
    const existing = await this.prisma.surveyParticipations.findMany({
      where: { survey_id: id },
      select: { participant_id: true },
    });
    const already = new Set(existing.map((e) => e.participant_id));
    const participants = (
      await this.prisma.participants.findMany({ select: { id: true, email: true } })
    ).filter((p) => !already.has(p.id));
    const invitedParticipants = await this.invite(survey, participants);
    return { invitedParticipants, emailsSent: this.mailService.isConfigured };
  }

  findAll(filter: FilterSurveyDto) {
    return this.prisma.surveys.findMany({
      // MongoDB treats `contains` as a regular expression, so escape the text.
      where: filter.name
        ? { name: { contains: filter.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), mode: "insensitive" } }
        : undefined,
      orderBy: { createdAt: "desc" },
    });
  }

  async findOne(id: string) {
    assertObjectId(id, "survey id");
    const survey = await this.prisma.surveys.findUnique({ where: { id } });
    if (!survey) throw new NotFoundException("Survey not found");
    return survey;
  }

  /**
   * Participant entry point: checks the access code and email, creates the
   * participant's pairs on first visit, and returns them with task details.
   */
  async validateSurvey({ key, email }: ValidateSurveyDto) {
    const invalid = new NotFoundException("Invalid access code or email");
    const participation = await this.prisma.surveyParticipations.findUnique({
      where: { survey_access_code: key.trim() },
    });
    if (!participation) throw invalid;

    const participant = await this.prisma.participants.findUnique({
      where: { id: participation.participant_id },
    });
    if (!participant || participant.email.toLowerCase() !== email.trim().toLowerCase()) throw invalid;

    const survey = await this.prisma.surveys.findUnique({ where: { id: participation.survey_id } });
    if (!survey) throw invalid;

    const tasks = await this.prisma.tasks.findMany({
      where: { taskSet_id: { in: survey.taskSet_ids } },
      select: { id: true },
    });
    await this.surveyResponseService.ensurePairs(
      participation.id,
      tasks.map((t) => t.id),
      survey.pairsPerSurvey,
    );

    const pairs = await this.prisma.surveyResponses.findMany({
      where: { surveyParticipation_id: participation.id },
      orderBy: { id: "asc" },
    });
    const taskIds = [...new Set(pairs.flatMap((p) => [p.task_1_id, p.task_2_id]))];
    const taskById = new Map(
      (
        await inChunks(taskIds, (batch) =>
          this.prisma.tasks.findMany({ where: { id: { in: batch } }, select: TASK_FIELDS }),
        )
      ).map(
        (t) => [t.id, t],
      ),
    );

    return {
      surveyName: survey.name,
      total: pairs.length,
      answered: pairs.filter((p) => p.difficult_task_id).length,
      pairs: pairs
        .filter((p) => taskById.has(p.task_1_id) && taskById.has(p.task_2_id))
        .map((p) => {
          // Randomise left/right so position doesn't bias the answer.
          const [left, right] = shuffleArray([taskById.get(p.task_1_id), taskById.get(p.task_2_id)]);
          return { id: p.id, difficult_task_id: p.difficult_task_id, task_1: left, task_2: right };
        }),
    };
  }

  async getSurveyStat(id: string) {
    const survey = await this.findOne(id);
    const sets = await this.taskService.findTaskSetNames(survey.taskSet_ids);
    const nameById = new Map(sets.map((s) => [s.id, s.name]));
    const taskSetNames = survey.taskSet_ids.map((sid) => nameById.get(sid) ?? "(deleted task set)");

    const participations = await this.prisma.surveyParticipations.findMany({
      where: { survey_id: id },
      select: { status: true },
    });
    const total = survey.pairsPerSurvey;
    return {
      taskSetNames,
      classes: survey.classes,
      pairsPerSurvey: survey.pairsPerSurvey,
      participantStats: {
        notStarted: participations.filter((p) => p.status === 0).length,
        inProgress: participations.filter((p) => p.status > 0 && p.status < total).length,
        finished: participations.filter((p) => p.status >= total).length,
        participantsCount: participations.length,
      },
    };
  }

  /** Access codes and progress per participant, for sharing codes without email. */
  async getParticipants(id: string) {
    await this.findOne(id);
    const participations = await this.prisma.surveyParticipations.findMany({
      where: { survey_id: id },
    });
    const people = await inChunks(
      participations.map((p) => p.participant_id),
      (batch) =>
        this.prisma.participants.findMany({
          where: { id: { in: batch } },
          select: { id: true, name: true, email: true },
        }),
    );
    const byId = new Map(people.map((p) => [p.id, p]));
    return participations.map((p) => ({
      name: byId.get(p.participant_id)?.name ?? "(deleted participant)",
      email: byId.get(p.participant_id)?.email ?? "",
      accessCode: p.survey_access_code,
      answered: p.status,
    }));
  }

  /** Emails a reminder to every participant who hasn't finished. */
  async giveReminderUnFinishedSurvey(id: string) {
    const survey = await this.findOne(id);
    if (!this.mailService.isConfigured) {
      throw new BadRequestException("Email is not configured on the server (set EMAIL_HOST)");
    }
    if (!(await this.mailService.canConnect())) {
      throw new ServiceUnavailableException(
        "Cannot connect to the email server. Check the EMAIL_* settings and the server log.",
      );
    }
    const pending = await this.prisma.surveyParticipations.findMany({
      where: { survey_id: id, status: { lt: survey.pairsPerSurvey } },
    });
    const people = await inChunks(
      pending.map((p) => p.participant_id),
      (batch) =>
        this.prisma.participants.findMany({ where: { id: { in: batch } }, select: { id: true, email: true } }),
    );
    const emailById = new Map(people.map((p) => [p.id, p.email]));

    const results = await mapLimited(
      pending.filter((p) => emailById.has(p.participant_id)),
      5,
      (p) =>
        this.mailService.sendInvitation({
          to: emailById.get(p.participant_id),
          surveyName: survey.name,
          surveyAccessCode: p.survey_access_code,
          reminder: true,
        }),
    );
    const sent = results.filter(Boolean).length;
    return { sent, failed: results.length - sent };
  }

  /** Deletes a survey together with its participations and answers. */
  async remove(id: string) {
    await this.findOne(id);
    const participations = await this.prisma.surveyParticipations.findMany({
      where: { survey_id: id },
      select: { id: true },
    });
    // Answers first, in batches, then the participations and the survey itself.
    // If this is interrupted the survey still exists and can be deleted again.
    for (const batch of chunk(participations.map((p) => p.id), 500)) {
      await this.prisma.surveyResponses.deleteMany({ where: { surveyParticipation_id: { in: batch } } });
    }
    await this.prisma.surveyParticipations.deleteMany({ where: { survey_id: id } });
    await this.prisma.surveys.delete({ where: { id } });
    return { success: true };
  }

  /** Per task pair: how often it was compared and how often each side was chosen. */
  async generateSurveyReport(id: string) {
    const survey = await this.findOne(id);
    const participations = await this.prisma.surveyParticipations.findMany({
      where: { survey_id: id },
      select: { id: true },
    });
    const responses = await inChunks(
      participations.map((p) => p.id),
      (batch) =>
        this.prisma.surveyResponses.findMany({
          where: { surveyParticipation_id: { in: batch }, difficult_task_id: { not: null } },
          select: { task_1_id: true, task_2_id: true, difficult_task_id: true },
        }),
    );
    const tasks = await this.prisma.tasks.findMany({
      where: { taskSet_id: { in: survey.taskSet_ids } },
      select: { id: true, description: true },
    });
    const description = new Map(tasks.map((t) => [t.id, t.description]));

    const report = new Map<string, any>();
    for (const r of responses) {
      const [first, second] = r.task_1_id < r.task_2_id ? [r.task_1_id, r.task_2_id] : [r.task_2_id, r.task_1_id];
      const key = `${first}|${second}`;
      if (!report.has(key)) {
        report.set(key, {
          task_1_id: first,
          task_2_id: second,
          task_1_difficult_count: 0,
          task_2_difficult_count: 0,
          total_comparisons: 0,
        });
      }
      const entry = report.get(key);
      entry.total_comparisons += 1;
      if (r.difficult_task_id === first) entry.task_1_difficult_count += 1;
      else entry.task_2_difficult_count += 1;
    }

    return [...report.values()].map((e) => ({
      ...e,
      task_1_description: description.get(e.task_1_id) ?? "N/A",
      task_2_description: description.get(e.task_2_id) ?? "N/A",
    }));
  }
}
