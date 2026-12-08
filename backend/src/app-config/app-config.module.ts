import { Module } from "@nestjs/common";
import { TasksModule } from "src/tasks/tasks.module";
import { AppConfigController } from "./app-config.controller";

@Module({
  imports: [TasksModule],
  controllers: [AppConfigController],
})
export class AppConfigModule {}
