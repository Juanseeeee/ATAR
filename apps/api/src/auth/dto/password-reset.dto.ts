import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class ForgotPasswordDto {
  @IsEmail({}, { message: 'Ingresá un email válido.' })
  @MaxLength(254)
  email!: string;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(8, {
    message: 'La contraseña tiene que tener al menos 8 caracteres.',
  })
  @MaxLength(128)
  password!: string;
}
