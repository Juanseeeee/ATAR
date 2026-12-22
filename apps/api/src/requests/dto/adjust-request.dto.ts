import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class AdjustRequestItemDto {
  @IsString()
  @MaxLength(64)
  requestItemId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

/**
 * Ajuste puntual de una solicitud abierta (lo usa ATARIA): cambia cantidades
 * de renglones o la fecha de entrega, sin tocar el resto de la solicitud.
 */
export class AdjustRequestDto {
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => AdjustRequestItemDto)
  items?: AdjustRequestItemDto[];
}
