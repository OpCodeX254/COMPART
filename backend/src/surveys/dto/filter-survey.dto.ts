import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString } from "class-validator";

export class FilterSurveyDto {
  @ApiPropertyOptional({ description: "Part of the survey name (case-insensitive)", example: "2026" })
  @IsOptional()
  @IsString()
  name?: string;
}
