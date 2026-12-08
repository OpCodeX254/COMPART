import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches } from "class-validator";

export class CreateParticipantDto {
  @ApiProperty({ example: "participant@example.com" })
  @IsEmail()
  email: string;

  @ApiProperty({ example: "Jane Doe" })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: "$property must not be blank" })
  name: string;

  @ApiPropertyOptional({ example: "Student" })
  @IsOptional()
  @IsString()
  designation?: string;

  @ApiPropertyOptional({ example: "Dhaka" })
  @IsOptional()
  @IsString()
  location?: string;

  @ApiPropertyOptional({ example: "Example University" })
  @IsOptional()
  @IsString()
  institution?: string;
}
