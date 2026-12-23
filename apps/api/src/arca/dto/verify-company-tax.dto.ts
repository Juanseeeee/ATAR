import { IsOptional, IsString, MaxLength } from 'class-validator';

export class VerifyCompanyTaxDto {
  /** CUIT a verificar; si no viene, el que ya tiene cargado la empresa. */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  taxId?: string;
}
