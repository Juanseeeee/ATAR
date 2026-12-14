import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** Lo comun a las salidas del pedido armado con ATARIA. */
class AdvisorOrderBaseDto {
  /** Renglones del pedido ({ product, family, category, quantity, unit, specs, notes }); se validan en el servicio. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @IsObject({ each: true })
  lines!: Record<string, unknown>[];

  /** Localidad de entrega elegida en el chat (si no, se usa la de la empresa). */
  @IsOptional()
  @IsString()
  @Matches(/^\d{6,12}$/)
  localityId?: string;

  /** Lo que conto el comprador en el chat, para que el vendedor tenga el contexto. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  buyerSaid?: string;
}

/** "Pedir cotizaciones" con las opciones de busqueda (sin pasar por Claude). */
export class AdvisorOptionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @IsObject({ each: true })
  lines!: Record<string, unknown>[];

  @IsOptional()
  @IsString()
  @Matches(/^\d{6,12}$/)
  localityId?: string;
}

/** "Enviar a mi vendedor": el pedido va a una sola empresa, asignado a ese vendedor. */
export class AdvisorSendToSellerDto extends AdvisorOrderBaseDto {
  @IsString()
  @MaxLength(64)
  supplierCompanyId!: string;

  /** Si no viene, se usa el vendedor que ya lo atiende en esa empresa. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sellerUserId?: string;
}

/** Con qué vendedor de cada empresa quiere hablar el comprador. */
export class AdvisorSellerChoiceDto {
  @IsString()
  @MaxLength(64)
  supplierCompanyId!: string;

  @IsString()
  @MaxLength(64)
  sellerUserId!: string;
}

/** "Pedir cotizaciones": la misma ficha a varios proveedores elegidos por el comprador. */
export class AdvisorRequestQuotesDto extends AdvisorOrderBaseDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  supplierCompanyIds!: string[];

  /** Vendedor elegido en las empresas que tienen más de uno. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => AdvisorSellerChoiceDto)
  sellers?: AdvisorSellerChoiceDto[];
}

/** Los vendedores de cada empresa, para elegir con quién hablar. */
export class AdvisorSupplierSellersDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  supplierCompanyIds!: string[];
}
