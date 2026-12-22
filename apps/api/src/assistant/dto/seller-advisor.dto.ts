import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsObject,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import { AssistantMessageDto } from './assistant.dto';

/** Un turno de la ATARIA de ventas: la charla y los datos del vendedor con refs cortas. */
export class SellerInterpretDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => AssistantMessageDto)
  messages!: AssistantMessageDto[];

  /** { requests, quotes, conversations, sellers }; se valida en el servicio. */
  @IsObject()
  context!: Record<string, unknown>;

  /** Ref corta (S1, C1) → id real; Claude no la ve. Se valida en el servicio. */
  @IsOptional()
  @IsObject()
  refIds?: Record<string, unknown>;
}
