import { PrismaService } from "src/prisma/prisma.service";

const MODEL_METHODS = [
  "findUnique",
  "findFirst",
  "findMany",
  "count",
  "create",
  "createMany",
  "update",
  "updateMany",
  "delete",
  "deleteMany",
] as const;

const MODELS = [
  "users",
  "taskSets",
  "tasks",
  "participants",
  "surveys",
  "surveyParticipations",
  "surveyResponses",
] as const;

type ModelMock = Record<(typeof MODEL_METHODS)[number], jest.Mock>;
export type PrismaMock = Record<(typeof MODELS)[number], ModelMock> & {
  $connect: jest.Mock;
  $disconnect: jest.Mock;
};

/** A PrismaService stand-in where every model method is a jest.fn(). */
export function createPrismaMock(): PrismaMock {
  const mock = { $connect: jest.fn(), $disconnect: jest.fn() } as unknown as PrismaMock;
  for (const model of MODELS) {
    mock[model] = Object.fromEntries(MODEL_METHODS.map((m) => [m, jest.fn()])) as ModelMock;
  }
  return mock;
}

/** Casts the mock for constructors that expect a PrismaService. */
export const asPrisma = (mock: PrismaMock) => mock as unknown as PrismaService;

/** A valid lower-case ObjectId string, different for each n. */
export const oid = (n: number) => n.toString(16).padStart(24, "0");
