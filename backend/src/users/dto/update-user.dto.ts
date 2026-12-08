import { NOT_EXAMPLE_PASSWORD } from "src/common/passwords";
import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsNotEmpty, IsOptional, IsString, MinLength, Matches } from "class-validator";

export class UpdateUserDto {
  @ApiPropertyOptional({ example: "change-me-to-a-new-password", description: "At least 8 characters" })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @Matches(NOT_EXAMPLE_PASSWORD, { message: "password must not be an example value from the docs" })
  password?: string;

  @ApiPropertyOptional({ example: "admin" })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: "$property must not be blank" })
  username?: string;

  @ApiPropertyOptional({ example: "Jane Doe" })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: "$property must not be blank" })
  name?: string;
}
