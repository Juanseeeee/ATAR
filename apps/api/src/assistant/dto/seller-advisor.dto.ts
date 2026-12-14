import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsObject,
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
}
