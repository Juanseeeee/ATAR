import {
  IsBase64,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class SendMessageDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  body?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  attachmentName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  attachmentMimeType?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10 * 1024 * 1024)
  attachmentSize?: number;

  @IsOptional()
  @IsBase64()
  attachmentBase64?: string;

  /** El adjunto es una nota de voz grabada en el chat (se transcribe sola). */
  @IsOptional()
  @IsBoolean()
  voiceNote?: boolean;

  /** Duración de la nota de voz, en segundos. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(600)
  attachmentDurationSec?: number;
}
