import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateSellerDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  firstName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  lastName!: string;
}
