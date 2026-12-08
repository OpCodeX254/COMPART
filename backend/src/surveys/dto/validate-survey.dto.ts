import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsNotEmpty, IsString } from "class-validator";

export class ValidateSurveyDto {
  @ApiProperty({ description: "The participant's survey access code" })
  @IsString()
  @IsNotEmpty()
  key: string;

  @ApiProperty({ example: "participant@example.com" })
  @IsEmail()
  email: string;
}
