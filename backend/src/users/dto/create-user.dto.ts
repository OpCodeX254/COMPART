import { NOT_EXAMPLE_PASSWORD } from "src/common/passwords";
import { ApiProperty } from "@nestjs/swagger";
import { IsEmail, IsNotEmpty, IsString, MinLength, Matches } from "class-validator";

export class CreateUserDto {
  @ApiProperty({ example: "admin@example.com", description: "Email of the admin user" })
  @IsEmail()
  email: string;

  @ApiProperty({ example: "change-me-to-your-password", description: "At least 8 characters" })
  @IsString()
  @MinLength(8)
  @Matches(NOT_EXAMPLE_PASSWORD, { message: "password must not be an example value from the docs" })
  password: string;

  @ApiProperty({ example: "admin", description: "Username" })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: "$property must not be blank" })
  username: string;

  @ApiProperty({ example: "Jane Doe", description: "Full name" })
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/, { message: "$property must not be blank" })
  name: string;
}
