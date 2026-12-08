import { Module } from "@nestjs/common";
import { TaskRankerService } from "./tasks-ranker.service";
import { TasksController } from "./tasks.controller";
import { TasksService } from "./tasks.service";

@Module({
  controllers: [TasksController],
  providers: [TasksService, TaskRankerService],
  exports: [TasksService, TaskRankerService],
})
export class TasksModule {}
