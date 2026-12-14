import { BadRequestException } from "@nestjs/common";
import { oid } from "../../test/helpers/prisma-mock";
import { TasksController } from "./tasks.controller";
import { TasksService } from "./tasks.service";

describe("TasksController", () => {
  const tasks = {
    create: jest.fn(),
    createTasksSet: jest.fn(),
    bulkUploadToTaskSet: jest.fn(),
    updateTaskRank: jest.fn(),
    findAllTaskSets: jest.fn(),
    findOneTaskSet: jest.fn(),
    getRankingAlgorithms: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(),
  };
  const controller = new TasksController(tasks as unknown as TasksService);
  const req = { user: { sub: oid(1) } } as any;

  beforeEach(() => jest.clearAllMocks());

  it("create and createTaskSet record the uploader", async () => {
    const dto = { description: "d", solution: "s", initial_score: 0 };
    await controller.create(dto, req);
    await controller.createTaskSet({ name: "Set" }, req);
    expect(tasks.create).toHaveBeenCalledWith(dto, oid(1));
    expect(tasks.createTasksSet).toHaveBeenCalledWith({ name: "Set" }, oid(1));
  });

  it("uploadFile parses the CSV and imports the rows", async () => {
    const file = { buffer: Buffer.from("description,solution,initial_score\nd,s,1\n") } as Express.Multer.File;
    await controller.uploadFile(file, oid(9), req);
    expect(tasks.bulkUploadToTaskSet).toHaveBeenCalledWith(
      [{ description: "d", solution: "s", initial_score: "1" }],
      oid(9),
      oid(1),
    );
  });

  it("uploadFile rejects a missing file", async () => {
    await expect(controller.uploadFile(undefined, oid(9), req)).rejects.toThrow(BadRequestException);
    expect(tasks.bulkUploadToTaskSet).not.toHaveBeenCalled();
  });

  it("the other routes delegate to the service", async () => {
    await controller.rankTasks({ algorithm: "elo_ratings.py" });
    await controller.findAllTaskSets();
    await controller.findOneTaskSet(oid(2));
    controller.getAvailableAlgorithms();
    await controller.findAll(oid(2));
    await controller.findOne(oid(3));
    await controller.remove(oid(3));
    expect(tasks.updateTaskRank).toHaveBeenCalledWith({ algorithm: "elo_ratings.py" });
    expect(tasks.findAllTaskSets).toHaveBeenCalled();
    expect(tasks.findOneTaskSet).toHaveBeenCalledWith(oid(2));
    expect(tasks.getRankingAlgorithms).toHaveBeenCalled();
    expect(tasks.findAll).toHaveBeenCalledWith(oid(2));
    expect(tasks.findOne).toHaveBeenCalledWith(oid(3));
    expect(tasks.remove).toHaveBeenCalledWith(oid(3));
  });
});
