import { invalidFields, transformDto } from "../../../test/helpers/validate-dto";
import { CreateTasksSetDto } from "./create-task-set.dto";
import { CreateTaskDto } from "./create-task.dto";
import { RankTaskSetDto } from "./rank-task.dto";

const ID = "507F1F77BCF86CD799439011";

describe("CreateTaskDto", () => {
  const valid = { description: "Add numbers", solution: "print(1)", initial_score: 2 };

  it("accepts a task with or without a set", () => {
    expect(invalidFields(CreateTaskDto, valid)).toEqual([]);
    expect(invalidFields(CreateTaskDto, { ...valid, taskSet_id: ID })).toEqual([]);
  });

  it("lower-cases the task set id", () => {
    expect(transformDto(CreateTaskDto, { ...valid, taskSet_id: ID }).taskSet_id).toBe(ID.toLowerCase());
  });

  it.each([
    [{ taskSet_id: "nope" }, ["taskSet_id"]],
    [{ description: "  " }, ["description"]],
    [{ solution: "" }, ["solution"]],
    [{ initial_score: 3 }, ["initial_score"]],
    [{ initial_score: "1" }, ["initial_score"]],
    [{ initial_score: 1.5 }, ["initial_score"]],
  ])("rejects %p", (change, fields) => {
    expect(invalidFields(CreateTaskDto, { ...valid, ...change })).toEqual(fields);
  });
});

describe("CreateTasksSetDto", () => {
  it("needs a non-blank name of at most 200 characters", () => {
    expect(invalidFields(CreateTasksSetDto, { name: "Set" })).toEqual([]);
    expect(invalidFields(CreateTasksSetDto, { name: " " })).toEqual(["name"]);
    expect(invalidFields(CreateTasksSetDto, { name: "x".repeat(201) })).toEqual(["name"]);
  });
});

describe("RankTaskSetDto", () => {
  it("accepts an empty body", () => {
    expect(invalidFields(RankTaskSetDto, {})).toEqual([]);
  });

  it("only accepts whitelisted algorithms", () => {
    expect(invalidFields(RankTaskSetDto, { algorithm: "glicko_ratings.py" })).toEqual([]);
    expect(invalidFields(RankTaskSetDto, { algorithm: "../x.py" })).toEqual(["algorithm"]);
  });

  it("validates and lower-cases the survey id", () => {
    expect(invalidFields(RankTaskSetDto, { surveyId: "bad" })).toEqual(["surveyId"]);
    expect(transformDto(RankTaskSetDto, { surveyId: ID }).surveyId).toBe(ID.toLowerCase());
  });
});
