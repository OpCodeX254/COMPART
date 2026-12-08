import { Body, Controller, Delete, Get, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Request } from "express";
import { AccessTokenGuard } from "src/users/guard/accessToken.guard";
import { CreateSurveyDto } from "./dto/create-survey.dto";
import { FilterSurveyDto } from "./dto/filter-survey.dto";
import { UpdateDifficultyDto } from "./dto/update-difficulty.dto";
import { ValidateSurveyDto } from "./dto/validate-survey.dto";
import { SurveyResponseService } from "./survey-responses.service";
import { SurveysService } from "./surveys.service";

type AuthedRequest = Request & { user: { sub: string } };

@ApiTags("Surveys")
@Controller("surveys")
export class SurveysController {
  constructor(
    private readonly surveysService: SurveysService,
    private readonly surveyResponseService: SurveyResponseService,
  ) {}

  // ---- Participant endpoints (authenticated by access code + email) ----

  @Post("validate")
  @ApiOperation({ summary: "Participant: open a survey with access code + email and get the pairs" })
  validateSurvey(@Body() dto: ValidateSurveyDto) {
    return this.surveysService.validateSurvey(dto);
  }

  @Post("update-difficulty")
  @ApiOperation({ summary: "Participant: record which task of a pair is more difficult" })
  updateDifficulty(@Body() dto: UpdateDifficultyDto) {
    return this.surveyResponseService.updateDifficulty(dto);
  }

  // ---- Admin endpoints ----

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Post()
  @ApiOperation({ summary: "Create a survey; every registered participant gets an access code" })
  create(@Body() dto: CreateSurveyDto, @Req() req: AuthedRequest) {
    return this.surveysService.create(dto, req.user.sub);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Get()
  findAll(@Query() filter: FilterSurveyDto) {
    return this.surveysService.findAll(filter);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.surveysService.findOne(id);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Get(":id/stats")
  getSurveyStat(@Param("id") id: string) {
    return this.surveysService.getSurveyStat(id);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Get(":id/participants")
  @ApiOperation({ summary: "Participants of a survey with their access codes and progress" })
  getParticipants(@Param("id") id: string) {
    return this.surveysService.getParticipants(id);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Post(":id/participants")
  @ApiOperation({ summary: "Give access codes to participants registered after the survey was created" })
  inviteNewParticipants(@Param("id") id: string) {
    return this.surveysService.inviteNewParticipants(id);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Get(":id/report")
  @ApiOperation({ summary: "Pairwise results of a survey" })
  generateSurveyReport(@Param("id") id: string) {
    return this.surveysService.generateSurveyReport(id);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Post(":id/reminders")
  @ApiOperation({ summary: "Email a reminder to participants who haven't finished" })
  giveReminder(@Param("id") id: string) {
    return this.surveysService.giveReminderUnFinishedSurvey(id);
  }

  @ApiBearerAuth()
  @UseGuards(AccessTokenGuard)
  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.surveysService.remove(id);
  }
}
