import { BadRequestException } from "@nestjs/common";
import { oid } from "../../test/helpers/prisma-mock";
import { invalidFields } from "../../test/helpers/validate-dto";
import { CreateParticipantDto } from "./dto/create-participant.dto";
import { ParticipantsController } from "./participants.controller";
import { ParticipantsService } from "./participants.service";

describe("ParticipantsController", () => {
  const service = { create: jest.fn(), bulkCreate: jest.fn(), findAll: jest.fn(), findOneById: jest.fn(), remove: jest.fn() };
  const controller = new ParticipantsController(service as unknown as ParticipantsService);

  beforeEach(() => jest.clearAllMocks());

  it("routes delegate to the service", async () => {
    await controller.create({ email: "a@example.com", name: "A" });
    await controller.findAll();
    await controller.findOne(oid(1));
    await controller.remove(oid(1));
    expect(service.create).toHaveBeenCalledWith({ email: "a@example.com", name: "A" });
    expect(service.findAll).toHaveBeenCalled();
    expect(service.findOneById).toHaveBeenCalledWith(oid(1));
    expect(service.remove).toHaveBeenCalledWith(oid(1));
  });

  it("bulkCreate parses the uploaded CSV", async () => {
    const file = { buffer: Buffer.from("email,name\na@example.com,A\n") } as Express.Multer.File;
    await controller.bulkCreate(file);
    expect(service.bulkCreate).toHaveBeenCalledWith([{ email: "a@example.com", name: "A" }]);
  });

  it("bulkCreate rejects an empty upload", async () => {
    await expect(controller.bulkCreate({ buffer: Buffer.alloc(0) } as Express.Multer.File)).rejects.toThrow(
      BadRequestException,
    );
  });
});

describe("CreateParticipantDto", () => {
  it("needs a valid email and a non-blank name", () => {
    expect(invalidFields(CreateParticipantDto, { email: "a@example.com", name: "A", location: "Dhaka" })).toEqual([]);
    expect(invalidFields(CreateParticipantDto, { email: "x", name: " " })).toEqual(["email", "name"]);
    expect(invalidFields(CreateParticipantDto, { email: "a@example.com", name: "A", designation: 5 })).toEqual([
      "designation",
    ]);
  });
});
