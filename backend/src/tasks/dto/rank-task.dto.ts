import { LowerCase } from "src/common/lower-case.decorator";
import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsIn, IsMongoId, IsOptional } from "class-validator";
import { RANKING_ALGORITHMS, RANKING_ALGORITHM_FILES } from "src/common/constants";

export class RankTaskSetDto {
  @ApiPropertyOptional({
    enum: RANKING_ALGORITHM_FILES,
    description: `Default: DEFAULT_RANKING_ALGORITHM (${RANKING_ALGORITHMS.BRADLEY_TERRY})`,
  })
  @IsOptional()
  @IsIn(RANKING_ALGORITHM_FILES)
  algorithm?: string;

  @ApiPropertyOptional({
    description:
      "Rank using only this survey's responses and its number of classes. " +
      "If omitted, all answered responses are used with DEFAULT_CLASSES classes.",
  })
  @IsOptional()
  @IsMongoId()
  @LowerCase()
  surveyId?: string;
}
