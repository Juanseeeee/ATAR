import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class UpdateCompanyLocationDto {
  /** Id de la localidad (Georef), de GET /locations/search. */
  @IsString()
  @Matches(/^\d{6,12}$/)
  localityId!: string;
}

export const REFERENCE_PRICE_CURRENCIES = ['ARS', 'USD'] as const;

export class ReferencePriceDto {
  /** Rubro del catalogo. */
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  category!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  productName!: string;

  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  @Max(1_000_000_000)
  unitPrice!: number;

  @IsOptional()
  @IsIn(REFERENCE_PRICE_CURRENCIES)
  currency?: (typeof REFERENCE_PRICE_CURRENCIES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(40)
  unit?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  minQuantity?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string | null;
}

export class RateSupplierDto {
  @IsInt()
  @Min(1)
  @Max(5)
  score!: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string | null;
}
