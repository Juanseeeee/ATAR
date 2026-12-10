import { IsIn, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { SELLER_COMMISSION_OPTIONS } from '../fees';

export class UpdateFeeSettingsDto {
  /** % del vendedor que se suma al precio: 0,5% o 1%. */
  @Type(() => Number)
  @IsIn([...SELLER_COMMISSION_OPTIONS])
  sellerCommissionPercent!: number;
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
