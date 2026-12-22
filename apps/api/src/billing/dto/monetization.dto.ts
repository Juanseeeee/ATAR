import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { SELLER_COMMISSION_OPTIONS } from '../fees';

export class UpdateFeeSettingsDto {
  /** % del vendedor que se suma al precio: 0,5% o 1%. */
  @IsOptional()
  @Type(() => Number)
  @IsIn([...SELLER_COMMISSION_OPTIONS])
  sellerCommissionPercent?: number;

  /** Bonificacion al comprador por entrega recibida (la financia ATAR). 0 = apagada. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(5)
  buyerBonusPercent?: number;
}

export class FeeRatesQueryDto {
  @IsOptional()
  @IsString()
  requestId?: string;

  @IsOptional()
  @IsString()
  currency?: string;
}

export class OperationsQueryDto {
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsString()
  supplierCompanyId?: string;
}
