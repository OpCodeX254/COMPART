import { Module } from "@nestjs/common";
import { TasksModule } from "src/tasks/tasks.module";
import { MailService } from "./mail.service";
import { SurveyResponseService } from "./survey-responses.service";
import { SurveysController } from "./surveys.controller";
import { SurveysService } from "./surveys.service";

@Module({
  imports: [TasksModule],
  controllers: [SurveysController],
  providers: [SurveysService, MailService, SurveyResponseService],
})
export class SurveysModule {}
