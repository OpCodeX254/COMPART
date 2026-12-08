import { ApiProperty } from "@nestjs/swagger";
import { IsNotEmpty, IsString, MaxLength, Matches } from "class-validator";

export class CreateTasksSetDto {
  @ApiProperty({ example: "Set 1", description: "Name of the task set" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  @Matches(/\S/, { message: "$property must not be blank" })
  name: string;
}
