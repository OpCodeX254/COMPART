import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiQuery, ApiTags } from "@nestjs/swagger";
import { Request } from "express";
import { csvUploadOptions, parseCsv } from "src/common/csv";
import { AccessTokenGuard } from "src/users/guard/accessToken.guard";
import { CreateTasksSetDto } from "./dto/create-task-set.dto";
import { CreateTaskDto } from "./dto/create-task.dto";
import { RankTaskSetDto } from "./dto/rank-task.dto";
import { TasksService } from "./tasks.service";

type AuthedRequest = Request & { user: { sub: string } };

@ApiBearerAuth()
@ApiTags("Tasks")
@UseGuards(AccessTokenGuard)
@Controller("tasks")
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Post()
  create(@Body() dto: CreateTaskDto, @Req() req: AuthedRequest) {
    return this.tasksService.create(dto, req.user.sub);
  }

  @Post("set")
  createTaskSet(@Body() dto: CreateTasksSetDto, @Req() req: AuthedRequest) {
    return this.tasksService.createTasksSet(dto, req.user.sub);
  }

  @Post("set/:id/upload")
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    description: "CSV with columns description, solution, initial_score",
    schema: { type: "object", properties: { file: { type: "string", format: "binary" } } },
  })
  @UseInterceptors(FileInterceptor("file", csvUploadOptions))
  async uploadFile(
    @UploadedFile() file: Express.Multer.File,
    @Param("id") taskSetId: string,
    @Req() req: AuthedRequest,
  ) {
    const rows = await parseCsv(file);
    return this.tasksService.bulkUploadToTaskSet(rows, taskSetId, req.user.sub);
  }

  @Post("rank")
  rankTasks(@Body() dto: RankTaskSetDto) {
    return this.tasksService.updateTaskRank(dto);
  }

  @Get("sets")
  findAllTaskSets() {
    return this.tasksService.findAllTaskSets();
  }

  @Get("sets/:id")
  findOneTaskSet(@Param("id") id: string) {
    return this.tasksService.findOneTaskSet(id);
  }

  @Get("available-algorithms")
  getAvailableAlgorithms() {
    return this.tasksService.getRankingAlgorithms();
  }

  @Get()
  @ApiQuery({ name: "taskSetId", required: false })
  findAll(@Query("taskSetId") taskSetId?: string) {
    return this.tasksService.findAll(taskSetId);
  }

  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.tasksService.findOne(id);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.tasksService.remove(id);
  }
}
