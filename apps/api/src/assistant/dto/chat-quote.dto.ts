import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

/** Un renglón de la cotización que arma el vendedor desde el chat. */
export class ChatQuoteLineDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  product!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  category?: string;

  @IsInt({
    message: 'La cantidad de cada producto tiene que ser un número entero.',
  })
  @Min(1, {
    message: 'La cantidad de cada producto tiene que ser mayor a cero.',
  })
  quantity!: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  unit?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1200)
  specifications?: string;

  /** Precio unitario neto del vendedor (el cliente lo ve con las comisiones). */
  @IsNumber({}, { message: 'Poné el precio unitario de cada producto.' })
  @Min(0)
  unitPrice!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CreateChatQuoteDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'La cotización necesita al menos un producto.' })
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ChatQuoteLineDto)
  lines!: ChatQuoteLineDto[];

  @IsIn(['ARS', 'USD'])
  currency!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  leadTimeDays?: number;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  paymentTerms?: string;

  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minimumOrder?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1200)
  technicalComment?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  deliveryLocation?: string;
}
