import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class AssistantMessageDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  text!: string;
}

export const ASSISTANT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;

export class AssistantImageDto {
  /** Base64 sin el prefijo data:. Claude acepta hasta 5 MB por imagen. */
  @IsString()
  @MinLength(100)
  @MaxLength(6_800_000)
  data!: string;

  @IsIn(ASSISTANT_IMAGE_TYPES)
  mediaType!: (typeof ASSISTANT_IMAGE_TYPES)[number];
}

export class AssistantDocumentDto {
  /** PDF en base64 sin el prefijo data: (hasta ~8 MB). */
  @IsString()
  @MinLength(100)
  @MaxLength(11_000_000)
  data!: string;

  @IsIn(['application/pdf'])
  mediaType!: 'application/pdf';

  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;
}

export class AssistantTurnDto {
  /** La conversacion hasta ahora; el ultimo mensaje es el del comprador. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => AssistantMessageDto)
  messages!: AssistantMessageDto[];

  /** Foto de una lista escrita o factura, adjunta al ultimo mensaje. */
  @IsOptional()
  @ValidateNested()
  @Type(() => AssistantImageDto)
  image?: AssistantImageDto;

  /** PDF (pedido anterior, presupuesto, ficha tecnica); solo lo usa el asesor. */
  @IsOptional()
  @ValidateNested()
  @Type(() => AssistantDocumentDto)
  document?: AssistantDocumentDto;

  /** Pedido armado hasta ahora ({ items, delivery }); se valida en el servicio. */
  @IsOptional()
  @IsObject()
  state?: Record<string, unknown>;
}

export class AssistantTranscribeDto {
  /** Audio grabado en el navegador, en base64 sin el prefijo data:. */
  @IsString()
  @MinLength(100)
  @MaxLength(10_000_000)
  audioBase64!: string;

  @IsString()
  @MaxLength(100)
  @Matches(/^audio\/[a-z0-9.+-]+(;.*)?$/i)
  mimeType!: string;
}

export class AssistantSpeakDto {
  @IsString()
  @MinLength(1)
  @MaxLength(700)
  text!: string;
}

export const ADVISOR_RANKINGS = ['nearest', 'cheapest', 'top_rated'] as const;

/** Botones "mas cercanos / mejor precio / mejor calificados" (sin pasar por Claude). */
export class AdvisorRankDto {
  /** Renglones del pedido ({ product, family, category, quantity, unit, specs, notes }); se validan en el servicio. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @IsObject({ each: true })
  lines!: Record<string, unknown>[];

  @IsIn(ADVISOR_RANKINGS)
  ranking!: (typeof ADVISOR_RANKINGS)[number];

  /** Localidad elegida en el chat (si no, se usa la de la empresa). */
  @IsOptional()
  @IsString()
  @Matches(/^\d{6,12}$/)
  localityId?: string;
}
