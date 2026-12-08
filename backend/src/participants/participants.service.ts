import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { isEmail } from "class-validator";
import { assertObjectId, chunk } from "src/common/utils";
import { PrismaService } from "src/prisma/prisma.service";
import { CreateParticipantDto } from "./dto/create-participant.dto";

const clean = (value: unknown) => String(value ?? "").trim();

@Injectable()
export class ParticipantsService {
  constructor(private prisma: PrismaService) {}

  findByEmail(email: string) {
    return this.prisma.participants.findUnique({ where: { email: email.toLowerCase() } });
  }

  async create(dto: CreateParticipantDto) {
    const email = dto.email.toLowerCase();
    if (await this.findByEmail(email)) {
      throw new ConflictException("A participant with this email already exists");
    }
    return this.prisma.participants.create({
      data: {
        email,
        name: dto.name.trim(),
        designation: clean(dto.designation),
        location: clean(dto.location),
        institution: clean(dto.institution),
      },
    });
  }

  /**
   * Imports CSV rows (email, name, designation, location, institution).
   * Rows with a missing/invalid email or name, duplicates within the file,
   * and emails that already exist are skipped and reported.
   */
  async bulkCreate(rows: Record<string, string>[]) {
    const skipped: { row: number; reason: string }[] = [];
    const seen = new Set<string>();
    const candidates: { row: number; data: any }[] = [];

    rows.forEach((row, index) => {
      const rowNumber = index + 2;
      const email = clean(row.email).toLowerCase();
      const name = clean(row.name);
      if (!isEmail(email)) return skipped.push({ row: rowNumber, reason: "invalid email" });
      if (!name) return skipped.push({ row: rowNumber, reason: "name is required" });
      if (seen.has(email)) return skipped.push({ row: rowNumber, reason: "duplicate email in file" });
      seen.add(email);
      candidates.push({
        row: rowNumber,
        data: {
          email,
          name,
          designation: clean(row.designation),
          location: clean(row.location),
          institution: clean(row.institution),
        },
      });
    });

    // Look up existing emails in chunks: one huge `in` query can exceed
    // MongoDB's 16 MB command size for very large files.
    const existing = new Set<string>();
    const emails = [...seen];
    for (let i = 0; i < emails.length; i += 5000) {
      const found = await this.prisma.participants.findMany({
        where: { email: { in: emails.slice(i, i + 5000) } },
        select: { email: true },
      });
      found.forEach((p) => existing.add(p.email));
    }
    const data = [];
    for (const c of candidates) {
      if (existing.has(c.data.email)) skipped.push({ row: c.row, reason: "participant already exists" });
      else data.push(c.data);
    }

    let count = 0;
    for (const batch of chunk(data, 1000)) {
      count += (await this.prisma.participants.createMany({ data: batch })).count;
    }
    skipped.sort((a, b) => a.row - b.row);
    return { created: count, skipped };
  }

  findAll() {
    return this.prisma.participants.findMany({ orderBy: { createdAt: "asc" } });
  }

  async findOneById(id: string) {
    assertObjectId(id, "participant id");
    const participant = await this.prisma.participants.findUnique({ where: { id } });
    if (!participant) throw new NotFoundException("Participant not found");
    return participant;
  }

  async remove(id: string) {
    await this.findOneById(id);
    const participations = await this.prisma.surveyParticipations.findMany({
      where: { participant_id: id },
      select: { id: true, survey_id: true },
    });
    const surveyIds = [...new Set(participations.map((p) => p.survey_id))];
    const liveSurveys = await this.prisma.surveys.count({ where: { id: { in: surveyIds } } });
    if (liveSurveys > 0) {
      throw new ConflictException("This participant is part of a survey. Delete the survey first.");
    }
    // Participations left behind by a survey deleted while it was inviting
    // would otherwise block this participant forever; clear them first.
    if (participations.length) {
      const ids = participations.map((p) => p.id);
      await this.prisma.surveyResponses.deleteMany({ where: { surveyParticipation_id: { in: ids } } });
      await this.prisma.surveyParticipations.deleteMany({ where: { id: { in: ids } } });
    }
    return this.prisma.participants.delete({ where: { id } });
  }
}
