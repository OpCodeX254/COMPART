import { Controller, Get } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { TaskRankerService } from "src/tasks/tasks-ranker.service";
import { appConfig, SURVEY_LIMITS } from "./app-config";

@ApiTags("Config")
@Controller("config")
export class AppConfigController {
  constructor(private readonly ranker: TaskRankerService) {}

  @Get()
  @ApiOperation({ summary: "Public, non-secret settings used by the frontend (defaults and limits)" })
  getConfig() {
    return {
      survey: {
        defaultPairsPerSurvey: appConfig.defaultPairsPerSurvey,
        defaultClasses: appConfig.defaultClasses,
        ...SURVEY_LIMITS,
      },
      ranking: {
        defaultAlgorithm: appConfig.defaultRankingAlgorithm,
        algorithms: this.ranker.getAvailableAlgorithms(),
      },
      emailEnabled: appConfig.emailEnabled,
      uploadMaxMb: appConfig.uploadMaxBytes / (1024 * 1024),
    };
  }
}
