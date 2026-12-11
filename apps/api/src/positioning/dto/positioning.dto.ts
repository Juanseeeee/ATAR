import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class SubscribePositioningDto {
  @IsString()
  @MaxLength(64)
  planId!: string;
}

export class SuggestPositioningDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  planId?: string;
}

export class UpdatePositioningPlanDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(140)
  tagline?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1_000_000)
  priceMonthly?: number;

  @IsOptional()
  @IsIn(['USD', 'ARS'])
  currency?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  features?: string[];
}
