import { LowerCase } from "src/common/lower-case.decorator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsInt, IsMongoId, IsNotEmpty, IsOptional, IsString, Matches } from "class-validator";
import { DIFFICULTY_LEVELS } from "src/common/constants";

export class CreateTaskDto {
  @ApiPropertyOptional({ description: "ID of the task set this task belongs to" })
  @IsOptional()
  @IsMongoId()
  @LowerCase()
  taskSet_id?: string;

  @ApiProperty({ example: "Write a program that adds two numbers." })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: "$property must not be blank" })
  description: string;

  @ApiProperty({ example: "a = int(input())\nb = int(input())\nprint(a + b)" })
  @IsString()
  @IsNotEmpty()
  solution: string;

  @ApiProperty({ example: 0, description: "Initial difficulty: 0 = easy, 1 = medium, 2 = hard" })
  @IsInt()
  @IsIn(DIFFICULTY_LEVELS)
  initial_score: number;
}
