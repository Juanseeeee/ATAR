import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const OPERATION_FILE_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

/** Archivo en base64 (remito, factura, foto). Maximo 5 MB. */
export class OperationFileDto {
  @IsString()
  @MaxLength(200)
  name!: string;

  @IsIn(OPERATION_FILE_TYPES)
  mimeType!: (typeof OPERATION_FILE_TYPES)[number];

  // ~5 MB en base64.
  @IsString()
  @MaxLength(7_000_000)
  data!: string;
}

export class DeliveryItemDto {
  @IsString()
  @MaxLength(64)
  lineKey!: string;

  @IsNumber()
  @Min(0.0001)
  quantity!: number;
}

export class CreateDeliveryDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => DeliveryItemDto)
  items!: DeliveryItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(60)
  remitoNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => OperationFileDto)
  remito?: OperationFileDto;
}

export class ReceiptItemDto {
  @IsString()
  @MaxLength(64)
  lineKey!: string;

  @IsNumber()
  @Min(0)
  received!: number;

  @IsNumber()
  @Min(0)
  rejected!: number;
}

export const RECEIPT_OUTCOMES = ['OK', 'DIFFERENCES', 'REJECTED'] as const;
export type ReceiptOutcome = (typeof RECEIPT_OUTCOMES)[number];

export class ConfirmReceiptDto {
  @IsIn(RECEIPT_OUTCOMES)
  outcome!: ReceiptOutcome;

  /** Obligatorio con diferencias: lo recibido conforme y lo rechazado por renglon. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => ReceiptItemDto)
  items?: ReceiptItemDto[];

  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  receiverName?: string;

  @IsOptional()
  @Matches(/^\d{6,9}$/, {
    message: 'El DNI tiene que tener entre 6 y 9 números, sin puntos.',
  })
  receiverDni?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1500)
  notes?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => OperationFileDto)
  evidence?: OperationFileDto;
}

export class CloseOrderDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ReadInvoiceDto {
  @IsIn(['INVOICE', 'CREDIT_NOTE'])
  kind!: 'INVOICE' | 'CREDIT_NOTE';

  @ValidateNested()
  @Type(() => OperationFileDto)
  file!: OperationFileDto;
}

export class InvoiceItemDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  lineKey?: string | null;

  @IsString()
  @MaxLength(300)
  description!: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  quantity?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  unitPrice?: number | null;
}

export class RegisterInvoiceDto {
  @IsIn(['INVOICE', 'CREDIT_NOTE'])
  kind!: 'INVOICE' | 'CREDIT_NOTE';

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  number!: string;

  @IsOptional()
  @IsDateString()
  issueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  cae?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  supplierTaxId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  buyerTaxId?: string;

  @IsIn(['ARS', 'USD'])
  currency!: string;

  @IsNumber()
  @Min(0.01)
  netAmount!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  taxAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  totalAmount?: number;

  @IsOptional()
  @IsBoolean()
  referencesOrder?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  documentId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(80)
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemDto)
  items?: InvoiceItemDto[];
}

export class AttachDocumentDto {
  @ValidateNested()
  @Type(() => OperationFileDto)
  file!: OperationFileDto;
}
