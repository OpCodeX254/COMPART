import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from "@nestjs/swagger";
import { csvUploadOptions, parseCsv } from "src/common/csv";
import { AccessTokenGuard } from "src/users/guard/accessToken.guard";
import { CreateParticipantDto } from "./dto/create-participant.dto";
import { ParticipantsService } from "./participants.service";

@ApiBearerAuth()
@ApiTags("Participants")
@UseGuards(AccessTokenGuard)
@Controller("participants")
export class ParticipantsController {
  constructor(private readonly participantsService: ParticipantsService) {}

  @Post()
  create(@Body() dto: CreateParticipantDto) {
    return this.participantsService.create(dto);
  }

  @Post("bulk-create")
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    description: "CSV with columns email, name, designation, location, institution",
    schema: { type: "object", properties: { file: { type: "string", format: "binary" } } },
  })
  @UseInterceptors(FileInterceptor("file", csvUploadOptions))
  async bulkCreate(@UploadedFile() file: Express.Multer.File) {
    return this.participantsService.bulkCreate(await parseCsv(file));
  }

  @Get()
  findAll() {
    return this.participantsService.findAll();
  }

  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.participantsService.findOneById(id);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.participantsService.remove(id);
  }
}
