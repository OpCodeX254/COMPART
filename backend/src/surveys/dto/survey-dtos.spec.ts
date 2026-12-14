import { invalidFields, transformDto } from "../../../test/helpers/validate-dto";
import { CreateSurveyDto } from "./create-survey.dto";
import { FilterSurveyDto } from "./filter-survey.dto";
import { UpdateDifficultyDto } from "./update-difficulty.dto";
import { ValidateSurveyDto } from "./validate-survey.dto";

const ID = "507F1F77BCF86CD799439011";

describe("CreateSurveyDto", () => {
  const valid = { name: "Spring", taskSet_ids: [ID] };

  it("accepts a survey and lower-cases the task set ids", () => {
    expect(invalidFields(CreateSurveyDto, { ...valid, classes: 4, pairPerSurvey: 10 })).toEqual([]);
    expect(transformDto(CreateSurveyDto, valid).taskSet_ids).toEqual([ID.toLowerCase()]);
  });

  it.each([
    [{ name: " " }, ["name"]],
    [{ taskSet_ids: [] }, ["taskSet_ids"]],
    [{ taskSet_ids: ["nope"] }, ["taskSet_ids"]],
    [{ taskSet_ids: ID }, ["taskSet_ids"]],
    [{ classes: 1 }, ["classes"]],
    [{ classes: 11 }, ["classes"]],
    [{ classes: 2.5 }, ["classes"]],
    [{ pairPerSurvey: 0 }, ["pairPerSurvey"]],
    [{ pairPerSurvey: 1001 }, ["pairPerSurvey"]],
  ])("rejects %p", (change, fields) => {
    expect(invalidFields(CreateSurveyDto, { ...valid, ...change })).toEqual(fields);
  });
});

describe("FilterSurveyDto", () => {
  it("allows an optional name", () => {
    expect(invalidFields(FilterSurveyDto, {})).toEqual([]);
    expect(invalidFields(FilterSurveyDto, { name: "x" })).toEqual([]);
    expect(invalidFields(FilterSurveyDto, { name: ["a", "b"] })).toEqual(["name"]);
  });
});

describe("UpdateDifficultyDto", () => {
  const valid = { accessCode: "code", pairId: ID, difficultTaskId: ID };

  it("accepts an answer and lower-cases both ids", () => {
    expect(invalidFields(UpdateDifficultyDto, valid)).toEqual([]);
    const dto = transformDto(UpdateDifficultyDto, valid);
    expect([dto.pairId, dto.difficultTaskId]).toEqual([ID.toLowerCase(), ID.toLowerCase()]);
  });

  it("rejects missing or invalid fields", () => {
    expect(invalidFields(UpdateDifficultyDto, { accessCode: "", pairId: "x", difficultTaskId: 5 })).toEqual([
      "accessCode",
      "difficultTaskId",
      "pairId",
    ]);
  });
});

describe("ValidateSurveyDto", () => {
  it("needs a key and a valid email", () => {
    expect(invalidFields(ValidateSurveyDto, { key: "k", email: "a@example.com" })).toEqual([]);
    expect(invalidFields(ValidateSurveyDto, { key: "", email: "nope" })).toEqual(["email", "key"]);
  });
});
