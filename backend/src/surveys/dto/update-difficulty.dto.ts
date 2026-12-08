import { LowerCase } from "src/common/lower-case.decorator";
import { ApiProperty } from "@nestjs/swagger";
import { IsMongoId, IsNotEmpty, IsString } from "class-validator";

export class UpdateDifficultyDto {
  @ApiProperty({ description: "The participant's survey access code" })
  @IsString()
  @IsNotEmpty()
  accessCode: string;

  @ApiProperty({ description: "ID of the pair being answered" })
  @IsMongoId()
  @LowerCase()
  pairId: string;

  @ApiProperty({ description: "ID of the task the participant found more difficult" })
  @IsMongoId()
  @LowerCase()
  difficultTaskId: string;
}
