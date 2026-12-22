import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { MembershipRole } from '@prisma/client';
import * as z from 'zod';
import type { AuthUser } from '../auth/auth-user.interface';
import { MonetizationService } from '../billing/monetization.service';
import { CompaniesService } from '../companies/companies.service';
import { SupplierDataService } from '../companies/supplier-data.service';
import { QuotesService } from '../quotes/quotes.service';
import { RequestsService } from '../requests/requests.service';
import { AssistantService } from './assistant.service';
import { SellerInterpretDto } from './dto/seller-advisor.dto';
import { RecordsAnswerAi } from './records-answer.ai';
import { FactsQuote, FactsRequest, requestFacts } from './records-facts';
import type { AssistantHistoryMessage } from './request-assistant.ai';
import {
  SellerAdvisorAi,
  SellerContextSchema,
  toSellerInterpretation,
} from './seller-advisor.ai';
import { HomeBriefingService } from './home-briefing.service';

const RefIdsSchema = z
  .record(z.string().regex(/^[SCK]\d{1,3}$/), z.string().min(1).max(40))
  .default({});

/**
 * ATARIA de ventas: interpreta lo que dice el vendedor sobre sus propios
 * datos. Las acciones (mandar una cotizacion, responder un chat) las hace la
 * pantalla con los endpoints de siempre, que controlan los permisos. Para
 * preguntas puntuales ("¿a cuánto la coticé?") lee la solicitud o la
 * cotizacion con esos mismos permisos y responde con los datos reales.
 */
@Injectable()
export class SellerAdvisorService {
  constructor(
    private readonly assistant: AssistantService,
    private readonly ai: SellerAdvisorAi,
    private readonly records: RecordsAnswerAi,
    private readonly requests: RequestsService,
    private readonly quotes: QuotesService,
    private readonly companies: CompaniesService,
    private readonly supplierData: SupplierDataService,
    private readonly monetization: MonetizationService,
    private readonly briefing: HomeBriefingService,
  ) {}

  async interpret(
    user: AuthUser,
    dto: SellerInterpretDto,
    activeCompanyId?: string,
  ) {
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
    const refIds = RefIdsSchema.safeParse(dto.refIds ?? {});
    if (!context.success || !refIds.success) {
      throw new BadRequestException(
        'Los datos del vendedor tienen un formato invalido.',
      );
    }
    this.assistant.consumeRateLimit(user.userId);
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Buenos_Aires',
    }).format(new Date());
    const history = dto.messages.slice(-40);
    const turn = toSellerInterpretation(
      await this.ai.interpret({
        history,
        context: context.data,
        today,
      }),
    );

    let answer: string | null = null;
    const id = turn.about_ref ? refIds.data[turn.about_ref] : undefined;
    if (turn.intent === 'ask_about' && turn.about_ref && id) {
      answer = await this.answerAbout(
        user,
        turn.about_ref,
        id,
        history,
        today,
        activeCompanyId,
      ).catch(() => null);
    }
    const clientId = turn.client_ref ? refIds.data[turn.client_ref] : undefined;
    const facts =
      turn.intent === 'my_numbers'
        ? () => this.numbersFacts(user, activeCompanyId)
        : turn.intent === 'operations'
          ? () => this.briefing.supplierFacts(user, activeCompanyId)
          : turn.intent === 'reviews'
            ? () => this.supplierData.receivedRatings(user, activeCompanyId)
            : turn.intent === 'billing'
              ? () => this.billingFacts(user, activeCompanyId)
              : turn.intent === 'client_note' && !turn.note_text && clientId
                ? () => this.clientFacts(user, clientId, activeCompanyId)
                : null;
    if (facts) {
      answer = await facts()
        .then((data) =>
          this.records.answer({
            audience: 'seller',
            history,
            facts: data,
            today,
          }),
        )
        .catch(() => null);
    }
    return { ...turn, answer };
  }

  /** "¿Cuánto vendí?", "¿cuál es mi mejor cliente?": métricas y clientes (del vendedor o de la empresa). */
  private async numbersFacts(user: AuthUser, activeCompanyId?: string) {
    const [metrics, customers] = await Promise.all([
      this.companies.metrics(user, activeCompanyId),
      this.companies.customers(user, activeCompanyId).catch(() => []),
    ]);
    return {
      alcance:
        metrics.scope === 'seller'
          ? 'Solo las solicitudes asignadas a este vendedor'
          : 'Toda la empresa',
      metricas: {
        solicitudesRecibidas: metrics.received,
        sinAsignar: metrics.unassigned,
        enRespuesta: metrics.inResponse,
        cotizadas: metrics.quoted,
        enNegociacion: metrics.negotiating,
        ganadas: metrics.won,
        perdidas: metrics.lost,
        cotizacionesEnviadas: metrics.quotesSent,
        cotizacionesGanadas: metrics.quotesAwarded,
        montoCotizado: metrics.quotedAmount,
        montoVendido: metrics.soldAmount,
        nota: 'Los montos suman lo cotizado y vendido sin distinguir moneda.',
      },
      clientes: (customers as unknown[]).slice(0, 15),
    };
  }

  /** "¿Cuánto le debo a ATAR?": lo pendiente de pago (solo el gerente lo ve). */
  private async billingFacts(user: AuthUser, activeCompanyId?: string) {
    const summary = await this.monetization.billingSummary(
      user,
      activeCompanyId,
    );
    if (!summary.canManage) {
      return {
        sinAcceso:
          'La facturacion con ATAR la ve solo el dueño o gerente de la empresa.',
      };
    }
    return summary;
  }

  /** "¿Qué tengo anotado de Escobar?": sus notas y cómo viene el cliente. */
  private async clientFacts(
    user: AuthUser,
    buyerCompanyId: string,
    activeCompanyId?: string,
  ) {
    const [notes, detail] = await Promise.all([
      this.companies.customerNotes(user, buyerCompanyId, activeCompanyId),
      this.companies
        .customerDetail(user, buyerCompanyId, activeCompanyId)
        .catch(() => null),
    ]);
    return {
      notasDelVendedor: notes.map((note) => ({
        fecha: note.createdAt,
        texto: note.body,
      })),
      cliente: detail,
    };
  }

  private async answerAbout(
    user: AuthUser,
    ref: string,
    id: string,
    history: AssistantHistoryMessage[],
    today: string,
    activeCompanyId?: string,
  ) {
    let request: FactsRequest;
    let quotes: FactsQuote[];
    if (ref.startsWith('C')) {
      const quote = await this.quotes.findOne(user, id, activeCompanyId);
      request = quote.request;
      quotes = [quote];
    } else {
      // findOne ya deja solo las cotizaciones de su empresa.
      const found = await this.requests.findOne(user, id, activeCompanyId);
      request = found;
      quotes = found.quotes;
    }
    return this.records.answer({
      audience: 'seller',
      history,
      facts: requestFacts(request, quotes, 'seller'),
      today,
    });
  }
}
