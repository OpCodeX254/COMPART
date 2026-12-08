import { LowerCase } from "src/common/lower-case.decorator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from "class-validator";
import { SURVEY_LIMITS } from "src/app-config/app-config";

export class CreateSurveyDto {
  @ApiProperty({ example: "Difficulty survey 2026" })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: "$property must not be blank" })
  name: string;

  @ApiProperty({ example: ["605c72f1bcf86cd799439011"], description: "Task sets the survey draws pairs from" })
  @IsArray()
  @ArrayNotEmpty()
  @IsMongoId({ each: true })
  @LowerCase()
  taskSet_ids: string[];

  @ApiPropertyOptional({
    example: 3,
    description: "Number of difficulty classes used when ranking (2-10). Default: DEFAULT_CLASSES (3)",
  })
  @IsOptional()
  @IsInt()
  @Min(SURVEY_LIMITS.minClasses)
  @Max(SURVEY_LIMITS.maxClasses)
  classes?: number;

  @ApiPropertyOptional({
    example: 20,
    description:
      "Pairs each participant compares (at most n·(n−1)/2 for n tasks). Default: NUMBER_OF_PAIRS (20)",
  })
  @IsOptional()
  @IsInt()
  @Min(SURVEY_LIMITS.minPairs)
  @Max(SURVEY_LIMITS.maxPairs)
  pairPerSurvey?: number;
}
