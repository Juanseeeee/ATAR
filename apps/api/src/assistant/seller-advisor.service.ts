import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { MembershipRole } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user.interface';
import { AssistantService } from './assistant.service';
import { SellerInterpretDto } from './dto/seller-advisor.dto';
import { SellerAdvisorAi, SellerContextSchema } from './seller-advisor.ai';

/**
 * ATARIA de ventas: interpreta lo que dice el vendedor sobre sus propios
 * datos. No lee ni cambia nada en la base: las acciones (mandar una
 * cotizacion, responder un chat) las hace la pantalla con los endpoints de
 * siempre, que controlan los permisos.
 */
@Injectable()
export class SellerAdvisorService {
  constructor(
    private readonly assistant: AssistantService,
    private readonly ai: SellerAdvisorAi,
  ) {}

  async interpret(user: AuthUser, dto: SellerInterpretDto) {
    const sells = user.memberships.some(
      (m) =>
        m.role === MembershipRole.SUPPLIER || m.role === MembershipRole.SELLER,
    );
    if (!sells) {
      throw new ForbiddenException(
        'La asistente de ventas es para proveedores y vendedores.',
      );
    }
    const last = dto.messages[dto.messages.length - 1];
    if (last.role !== 'user') {
      throw new BadRequestException(
        'El ultimo mensaje tiene que ser del vendedor.',
      );
    }
    const context = SellerContextSchema.safeParse(dto.context);
    if (!context.success) {
      throw new BadRequestException(
        'Los datos del vendedor tienen un formato invalido.',
      );
    }
    this.assistant.consumeRateLimit(user.userId);
    return this.ai.interpret({
      history: dto.messages.slice(-40),
      context: context.data,
      today: new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Argentina/Buenos_Aires',
      }).format(new Date()),
    });
  }
}
