import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  MembershipRole,
  NotificationType,
  QuoteItemAvailability,
  QuoteStatus,
  RequestEventType,
  RequestStatus,
  SettlementStatus,
} from '@prisma/client';
import { AuthUser } from '../auth/auth-user.interface';
import {
  BILLING_BLOCK_QUOTES_DAYS,
  BILLING_BLOCKED_MESSAGE,
} from '../billing/billing.constants';
import { BillingService } from '../billing/billing.service';
import { feeBreakdown, grossUnitPrice } from '../billing/fees';
import { resolveCompanyId, resolveOptionalCompanyId, resolveSupplierWorkspace } from '../common/workspace.util';
import { NotificationsService } from '../notifications/notifications.service';
import { TraceService } from '../operations/trace.service';
import { PrismaService } from '../prisma/prisma.service';
import { AssignmentsService } from '../requests/assignments.service';
import { CreateQuoteDto } from './dto/create-quote.dto';

@Injectable()
export class QuotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly assignmentsService: AssignmentsService,
    private readonly billingService: BillingService,
    private readonly trace: TraceService,
  ) {}

  async create(user: AuthUser, requestId: string, dto: CreateQuoteDto, activeCompanyId?: string) {
    const supplierCompanyId = this.getCompanyIdForRole(user, MembershipRole.SUPPLIER, activeCompanyId);
    await this.assertNotBlockedForDebt(supplierCompanyId);
    const supplierCompanyName = await this.getCompanyNameById(supplierCompanyId);

    const request = await this.prisma.request.findUnique({
      where: { id: requestId },
    });

    if (!request) {
      throw new NotFoundException('Pedido no encontrado.');
    }

    if (
      request.status !== RequestStatus.PUBLISHED &&
      request.status !== RequestStatus.REVIEWING
    ) {
      throw new BadRequestException('El pedido no admite nuevas cotizaciones en este estado.');
    }

    if (request.privateRequest) {
      // Destinatario por ID (autoritativo); fallback legacy a nombre exacto solo
      // si la solicitud no tiene destinatarios por ID cargados.
      const target = await this.prisma.requestTargetSupplier.findUnique({
        where: { requestId_supplierCompanyId: { requestId, supplierCompanyId } },
        select: { id: true },
      });
      let allowed = Boolean(target);
      if (!allowed) {
        const targetCount = await this.prisma.requestTargetSupplier.count({ where: { requestId } });
        allowed =
          targetCount === 0 &&
          this.matchesPreferredSupplier(request.preferredSupplierName, supplierCompanyName);
      }
      if (!allowed) {
        throw new ForbiddenException('El pedido es privado y no esta habilitado para tu empresa.');
      }
    }

    // Control de asignación: si la oportunidad está asignada a un vendedor
    // concreto, solo ese vendedor (o un gerente/admin) puede cotizar o
    // sobrescribir la cotización de la empresa. Evita que un vendedor pise el
    // trabajo de otro.
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    if (!workspace.isManager) {
      const assignment = await this.prisma.requestAssignment.findUnique({
        where: { requestId_supplierCompanyId: { requestId, supplierCompanyId } },
        select: { sellerUserId: true },
      });
      if (assignment?.sellerUserId && assignment.sellerUserId !== user.userId) {
        throw new ForbiddenException('Esta oportunidad esta asignada a otro vendedor de tu empresa.');
      }
    }

    const existingQuote = await this.prisma.quote.findFirst({
      where: {
        requestId,
        supplierCompanyId,
      },
    });

    // Comisiones que se suman al precio: el vendedor carga su neto y el
    // cliente ve neto + ATAR + vendedor. Los % quedan congelados en la
    // cotizacion (ver billing/fees.ts).
    const currency = dto.currency ?? existingQuote?.currency ?? 'ARS';
    const sellerUserId = await this.billingService.resolveQuoteSeller({
      supplierCompanyId,
      requestId,
      quotingUserId: user.userId,
    });
    const rates = await this.billingService.currentFeeRates({
      supplierCompanyId,
      currency,
      hasSeller: Boolean(sellerUserId),
    });

    // Precio unitario por producto: el total de la cotizacion es la suma de
    // (cantidad pedida del producto x precio unitario ofrecido). Si no vienen
    // items, se usa el amount legacy (una sola cifra total).
    let computedAmount = dto.amount;
    let quoteItemsData:
      | {
          requestItemId: string;
          unitPrice: number | null;
          netUnitPrice: number | null;
          availability: QuoteItemAvailability;
          note: string | null;
        }[]
      | null = null;
    if (dto.items && dto.items.length > 0) {
      const requestItems = await this.prisma.requestItem.findMany({
        where: { requestId },
        select: { id: true, quantity: true },
      });
      const byId = new Map(requestItems.map((item) => [item.id, item]));
      let total = 0;
      quoteItemsData = dto.items.map((line) => {
        const requestItem = byId.get(line.requestItemId);
        if (!requestItem) {
          throw new BadRequestException('Una de las lineas cotizadas no pertenece a esta solicitud.');
        }
        const availability = line.availability ?? QuoteItemAvailability.QUOTED;
        // Solo suma al total lo que tiene precio (cotizado o alternativa). Un
        // producto no disponible aporta 0 pero queda registrado con su nota.
        const price =
          availability !== QuoteItemAvailability.UNAVAILABLE && typeof line.unitPrice === 'number'
            ? line.unitPrice
            : null;
        if (price != null) {
          total += price * (requestItem.quantity ?? 0);
        }
        return {
          requestItemId: line.requestItemId,
          // Lo que ve el cliente, con las comisiones incluidas.
          unitPrice: price != null ? grossUnitPrice(price, rates) : null,
          netUnitPrice: price,
          availability,
          note: line.note?.trim() || null,
        };
      });
      computedAmount = total;
    }

    // computedAmount es el neto del vendedor; amount pasa a ser el precio al cliente.
    const fees = typeof computedAmount === 'number' ? feeBreakdown(computedAmount, rates) : null;
    const pricing = {
      amount: fees ? fees.grossAmount : computedAmount,
      netAmount: fees?.netAmount ?? null,
      platformFeePercent: fees ? rates.platformPercent : null,
      sellerFeePercent: fees ? rates.sellerPercent : null,
      platformFeeAmount: fees?.platformFeeAmount ?? null,
      sellerFeeAmount: fees?.sellerFeeAmount ?? null,
      sellerUserId,
    };

    if (existingQuote) {
      const [, updatedQuote] = await this.prisma.$transaction([
        this.prisma.request.update({
          where: { id: requestId },
          data: {
            status:
              request.status === RequestStatus.PUBLISHED ? RequestStatus.REVIEWING : request.status,
          },
        }),
        this.prisma.quote.update({
          where: { id: existingQuote.id },
          data: {
            ...pricing,
            currency,
            leadTimeDays: dto.leadTimeDays,
            paymentTerms: dto.paymentTerms,
            validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
            minimumOrder: dto.minimumOrder ?? null,
            technicalComment: dto.technicalComment,
            status: QuoteStatus.SUBMITTED,
            // Reemplaza las lineas por las nuevas (si se cotizo por producto).
            ...(quoteItemsData ? { items: { deleteMany: {}, create: quoteItemsData } } : {}),
          },
          include: {
            supplierCompany: true,
            request: true,
            items: { include: { requestItem: true } },
          },
        }),
        this.prisma.requestEvent.create({
          data: {
            requestId,
            type: RequestEventType.QUOTE_UPDATED,
            title: 'Cotizacion actualizada',
            detail: `${supplierCompanyName ?? 'Proveedor'} actualizo su propuesta comercial.`,
            actorRole: MembershipRole.SUPPLIER,
            actorCompanyName: supplierCompanyName ?? undefined,
          },
        }),
      ]);

      await this.notificationsService.createForCompany({
        companyId: request.buyerCompanyId,
        roles: [MembershipRole.BUYER],
        excludeUserId: user.userId,
        type: NotificationType.QUOTE_UPDATED,
        title: 'Cotizacion actualizada',
        detail: `${supplierCompanyName ?? 'Un proveedor'} actualizo su propuesta para ${request.title}.`,
        href: `/dashboard/comprador/cotizaciones/${updatedQuote.id}`,
        metadata: {
          quoteId: updatedQuote.id,
          requestId,
          supplierCompanyId,
        },
      });

      await this.assignmentsService.syncStatusFromQuote(
        supplierCompanyId,
        requestId,
        QuoteStatus.SUBMITTED,
        user.userId,
      );

      await this.recordQuoteRevision(updatedQuote);

      // Correlativo del presupuesto (ATAR-...-P01) para la trazabilidad.
      await this.trace.ensureQuietly(requestId);
      return updatedQuote;
    }

    const [, createdQuote] = await this.prisma.$transaction([
      this.prisma.request.update({
        where: { id: requestId },
        data: {
          status:
            request.status === RequestStatus.PUBLISHED ? RequestStatus.REVIEWING : request.status,
        },
      }),
      this.prisma.quote.create({
        data: {
          requestId,
          supplierCompanyId,
          ...pricing,
          currency,
          leadTimeDays: dto.leadTimeDays,
          paymentTerms: dto.paymentTerms,
          validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
          minimumOrder: dto.minimumOrder ?? null,
          technicalComment: dto.technicalComment,
          status: QuoteStatus.SUBMITTED,
          ...(quoteItemsData ? { items: { create: quoteItemsData } } : {}),
        },
        include: {
          supplierCompany: true,
          request: true,
          items: { include: { requestItem: true } },
        },
      }),
      this.prisma.requestEvent.create({
        data: {
          requestId,
          type: RequestEventType.QUOTE_SUBMITTED,
          title: 'Nueva cotizacion recibida',
          detail: `${supplierCompanyName ?? 'Proveedor'} envio una propuesta para esta solicitud.`,
          actorRole: MembershipRole.SUPPLIER,
          actorCompanyName: supplierCompanyName ?? undefined,
        },
      }),
    ]);

    await this.notificationsService.createForCompany({
      companyId: request.buyerCompanyId,
      roles: [MembershipRole.BUYER],
      excludeUserId: user.userId,
      type: NotificationType.QUOTE_SUBMITTED,
      title: 'Nueva cotizacion recibida',
      detail: `${supplierCompanyName ?? 'Un proveedor'} envio una propuesta para ${request.title}.`,
      href: `/dashboard/comprador/cotizaciones/${createdQuote.id}`,
      metadata: {
        quoteId: createdQuote.id,
        requestId,
        supplierCompanyId,
      },
    });

    await this.assignmentsService.syncStatusFromQuote(
      supplierCompanyId,
      requestId,
      QuoteStatus.SUBMITTED,
      user.userId,
    );

    await this.recordQuoteRevision(createdQuote);
    await this.trace.ensureQuietly(requestId);

    return createdQuote;
  }

  /** Guarda un snapshot de la cotizacion como nueva version (negociacion). */
  private async recordQuoteRevision(quote: {
    id: string;
    amount: number | null;
    currency: string;
    leadTimeDays: number | null;
    paymentTerms: string | null;
    technicalComment: string | null;
  }) {
    const version = (await this.prisma.quoteRevision.count({ where: { quoteId: quote.id } })) + 1;
    await this.prisma.quoteRevision.create({
      data: {
        quoteId: quote.id,
        version,
        amount: quote.amount,
        currency: quote.currency,
        leadTimeDays: quote.leadTimeDays,
        paymentTerms: quote.paymentTerms,
        technicalComment: quote.technicalComment,
      },
    });
  }

  /**
   * Proveedor con una liquidacion de ATAR vencida hace mas de 30 dias: no
   * puede enviar cotizaciones nuevas hasta regularizar (las ya enviadas siguen).
   */
  private async assertNotBlockedForDebt(companyId: string) {
    const limit = new Date(Date.now() - BILLING_BLOCK_QUOTES_DAYS * 24 * 60 * 60 * 1000);
    const blocking = await this.prisma.billingSettlement.findFirst({
      where: {
        companyId,
        status: { in: [SettlementStatus.ISSUED, SettlementStatus.PARTIALLY_PAID, SettlementStatus.OVERDUE] },
        dueAt: { lt: limit },
      },
      select: { id: true },
    });
    if (blocking) throw new ForbiddenException(BILLING_BLOCKED_MESSAGE);
  }

  async findMine(user: AuthUser, activeCompanyId?: string) {
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    const supplierCompanyId = workspace.companyId;

    // Un vendedor (no gerente) solo ve las cotizaciones de las solicitudes que
    // tiene asignadas; el gerente/admin ve todas las de la empresa. Alinea el
    // scoping con el de inbox/métricas/clientes.
    const sellerScope =
      workspace.isManager
        ? {}
        : {
            request: {
              assignments: {
                some: { supplierCompanyId, sellerUserId: user.userId },
              },
            },
          };

    return this.prisma.quote.findMany({
      where: {
        supplierCompanyId,
        ...sellerScope,
      },
      include: {
        request: {
          include: {
            buyerCompany: true,
            order: true,
            items: { orderBy: { position: 'asc' } },
          },
        },
        supplierCompany: true,
        items: { include: { requestItem: true } },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async findBuyerMine(user: AuthUser, activeCompanyId?: string) {
    const buyerCompanyId = this.getCompanyIdForRole(user, MembershipRole.BUYER, activeCompanyId);

    return this.prisma.quote.findMany({
      where: {
        request: {
          buyerCompanyId,
        },
      },
      include: {
        request: {
          include: {
            buyerCompany: true,
            order: true,
            items: { orderBy: { position: 'asc' } },
          },
        },
        supplierCompany: true,
        items: { include: { requestItem: true } },
      },
      orderBy: {
        updatedAt: 'desc',
      },
    });
  }

  async findOne(user: AuthUser, id: string, activeCompanyId?: string) {
    const quote = await this.prisma.quote.findUnique({
      where: { id },
      include: {
        supplierCompany: true,
        items: { include: { requestItem: true } },
        revisions: { orderBy: { version: 'asc' } },
        request: {
          include: {
            buyerCompany: true,
            order: true,
            items: { orderBy: { position: 'asc' } },
          },
        },
      },
    });

    if (!quote) {
      throw new NotFoundException('Cotizacion no encontrada.');
    }

    if (this.isAdmin(user)) {
      return quote;
    }

    const buyerCompanyId = this.getOptionalCompanyId(user, MembershipRole.BUYER, activeCompanyId);
    if (buyerCompanyId && quote.request.buyerCompanyId === buyerCompanyId) {
      return quote;
    }

    const supplierCompanyId = this.getOptionalCompanyId(user, MembershipRole.SUPPLIER, activeCompanyId);
    if (supplierCompanyId && quote.supplierCompanyId === supplierCompanyId) {
      return quote;
    }

    throw new ForbiddenException('No tenes acceso a esta cotizacion.');
  }

  private getCompanyIdForRole(user: AuthUser, role: MembershipRole, activeCompanyId?: string) {
    return resolveCompanyId(user, role, activeCompanyId);
  }

  private async getCompanyNameById(companyId: string) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: {
        name: true,
      },
    });

    return company?.name ?? null;
  }

  private getOptionalCompanyId(user: AuthUser, role: MembershipRole, activeCompanyId?: string) {
    return resolveOptionalCompanyId(user, role, activeCompanyId);
  }

  private matchesPreferredSupplier(
    preferredSupplierName: string | null | undefined,
    supplierCompanyName: string | null,
  ) {
    if (!preferredSupplierName || !supplierCompanyName) {
      return false;
    }

    return preferredSupplierName
      .split('|')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
      .includes(supplierCompanyName.trim().toLowerCase());
  }

  private isAdmin(user: AuthUser) {
    return user.memberships.some((item) => item.role === MembershipRole.ADMIN);
  }
}
