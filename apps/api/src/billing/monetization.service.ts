import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CommissionStatus,
  PositioningSubscriptionStatus,
  Prisma,
  QuoteStatus,
  RequestStatus,
  SellerCommissionStatus,
  SettlementStatus,
} from '@prisma/client';
import type { AuthUser } from '../auth/auth-user.interface';
import { isPlatformAdmin, resolveSupplierWorkspace } from '../common/workspace.util';
import { PrismaService } from '../prisma/prisma.service';
import { BillingService } from './billing.service';
import { roundMoney } from './billing.util';
import { SELLER_COMMISSION_OPTIONS } from './fees';

type CurrencyTotals = Record<string, number>;

function addTo(totals: CurrencyTotals, currency: string, amount: number | null | undefined) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return;
  totals[currency] = roundMoney((totals[currency] ?? 0) + amount);
}

function fullName(user?: { firstName: string; lastName: string } | null) {
  if (!user) return null;
  return `${user.firstName} ${user.lastName}`.trim() || null;
}

function parseDate(value?: string) {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException(`Fecha inválida: ${value}`);
  }
  return date;
}

/**
 * Monetización por venta: la comisión de ATAR y la del vendedor se suman al
 * precio de cada cotización. Acá viven las vistas: la empresa ve y paga las
 * comisiones de sus vendedores; ATAR ve todas las operaciones de punta a punta.
 */
@Injectable()
export class MonetizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly billing: BillingService,
  ) {}

  private assertAdmin(user: AuthUser) {
    if (!isPlatformAdmin(user)) {
      throw new ForbiddenException('Solo el equipo de ATAR puede ver esto.');
    }
  }

  // ---- Proveedor ----

  /**
   * Las comisiones que se le sumarían hoy a una cotización de quien está
   * cotizando (para mostrar el desglose en el formulario).
   */
  async feeRatesForQuote(
    user: AuthUser,
    params: { requestId?: string; currency?: string },
    activeCompanyId?: string,
  ) {
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    const currency = params.currency?.trim() || 'ARS';
    const sellerUserId = params.requestId
      ? await this.billing.resolveQuoteSeller({
          supplierCompanyId: workspace.companyId,
          requestId: params.requestId,
          quotingUserId: user.userId,
        })
      : workspace.isSeller
        ? user.userId
        : null;
    const rates = await this.billing.currentFeeRates({
      supplierCompanyId: workspace.companyId,
      currency,
      hasSeller: Boolean(sellerUserId),
    });
    let sellerName: string | null = null;
    if (sellerUserId) {
      const seller = await this.prisma.user.findUnique({
        where: { id: sellerUserId },
        select: { firstName: true, lastName: true },
      });
      sellerName = fullName(seller);
    }
    return { ...rates, currency, sellerUserId, sellerName };
  }

  /**
   * Comisiones de vendedores. El dueño ve las de toda la empresa; el vendedor,
   * solo las suyas.
   */
  async listSellerCommissions(user: AuthUser, activeCompanyId?: string) {
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    const where: Prisma.SellerCommissionWhereInput = {
      supplierCompanyId: workspace.companyId,
      ...(workspace.isManager ? {} : { sellerUserId: user.userId }),
    };
    const rows = await this.prisma.sellerCommission.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        seller: { select: { id: true, firstName: true, lastName: true, email: true } },
        request: {
          select: { id: true, title: true, buyerCompany: { select: { id: true, name: true } } },
        },
        quote: { select: { id: true, amount: true, netAmount: true, currency: true } },
      },
    });

    const totals: Record<string, { pending: CurrencyTotals; paid: CurrencyTotals }> = {};
    const bySeller = new Map<
      string,
      { sellerUserId: string; name: string | null; pending: CurrencyTotals; paid: CurrencyTotals; count: number }
    >();
    for (const row of rows) {
      if (row.status === SellerCommissionStatus.VOID) continue;
      const bucket = row.status === SellerCommissionStatus.PAID ? 'paid' : 'pending';
      totals.all ??= { pending: {}, paid: {} };
      addTo(totals.all[bucket], row.currency, row.amount);
      const entry = bySeller.get(row.sellerUserId) ?? {
        sellerUserId: row.sellerUserId,
        name: fullName(row.seller),
        pending: {},
        paid: {},
        count: 0,
      };
      addTo(entry[bucket], row.currency, row.amount);
      entry.count += 1;
      bySeller.set(row.sellerUserId, entry);
    }

    return {
      canManage: workspace.isManager,
      items: rows.map((row) => ({
        id: row.id,
        status: row.status,
        amount: row.amount,
        ratePercent: row.ratePercent,
        baseAmount: row.baseAmount,
        currency: row.currency,
        paidAt: row.paidAt,
        createdAt: row.createdAt,
        seller: { id: row.seller.id, name: fullName(row.seller), email: row.seller.email },
        request: { id: row.request.id, title: row.request.title },
        buyerCompany: row.request.buyerCompany,
        quote: row.quote,
      })),
      totals: totals.all ?? { pending: {}, paid: {} },
      bySeller: [...bySeller.values()],
    };
  }

  /** El dueño marca que ya le pagó la comisión a su vendedor. */
  async markSellerCommissionPaid(user: AuthUser, id: string, activeCompanyId?: string) {
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    if (!workspace.isManager) {
      throw new ForbiddenException('Solo el dueño de la empresa puede marcar comisiones pagadas.');
    }
    const commission = await this.prisma.sellerCommission.findUnique({ where: { id } });
    if (!commission || commission.supplierCompanyId !== workspace.companyId) {
      throw new NotFoundException('Comisión no encontrada.');
    }
    if (commission.status === SellerCommissionStatus.PAID) return commission;
    if (commission.status === SellerCommissionStatus.VOID) {
      throw new BadRequestException('La comisión está anulada.');
    }
    return this.prisma.sellerCommission.update({
      where: { id },
      data: {
        status: SellerCommissionStatus.PAID,
        paidAt: new Date(),
        markedPaidByUserId: user.userId,
      },
    });
  }

  /**
   * Lo que la empresa tiene para pagarle a ATAR: comisiones de ventas que
   * todavia no entraron en una liquidacion, el plan de posicionamiento del mes
   * en curso y las liquidaciones emitidas sin pagar. `pendingCount` alimenta
   * el numerito de "Facturacion" en el menu. Solo para el dueño.
   */
  async billingSummary(user: AuthUser, activeCompanyId?: string) {
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    const empty = {
      canManage: false,
      pendingCount: 0,
      unsettledCommissions: [],
      currentPlan: null,
      unsettledCharges: [],
      unpaidSettlements: [],
      upcomingTotals: {},
    };
    if (!workspace.isManager) return empty;
    const companyId = workspace.companyId;

    const [commissions, subscription, charges, settlements] = await Promise.all([
      this.prisma.billingCommission.findMany({
        where: {
          companyId,
          settlementId: null,
          status: { in: [CommissionStatus.PENDING, CommissionStatus.CONFIRMED] },
        },
        orderBy: { generatedAt: 'desc' },
        include: { request: { select: { id: true, title: true } } },
      }),
      this.prisma.positioningSubscription.findFirst({
        where: { companyId, status: PositioningSubscriptionStatus.ACTIVE },
        orderBy: { startedAt: 'desc' },
        include: { plan: { select: { name: true } } },
      }),
      this.prisma.billingCharge.findMany({
        where: { companyId, settlementId: null },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.billingSettlement.findMany({
        where: {
          companyId,
          status: {
            in: [SettlementStatus.ISSUED, SettlementStatus.PARTIALLY_PAID, SettlementStatus.OVERDUE],
          },
        },
        orderBy: { dueAt: 'asc' },
        select: {
          id: true,
          documentNumber: true,
          status: true,
          grandTotal: true,
          currency: true,
          dueAt: true,
          period: { select: { code: true } },
        },
      }),
    ]);

    const now = new Date();
    const periodCode = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    // El mes en curso del plan se cobra en la proxima liquidacion (salvo que
    // ya exista el cargo, que entonces se lista en unsettledCharges).
    const currentPlanBilled = charges.some((c) => c.periodCode === periodCode);
    const currentPlan =
      subscription && !currentPlanBilled
        ? {
            planName: subscription.plan.name,
            priceMonthly: subscription.priceMonthly,
            currency: subscription.currency,
            periodCode,
          }
        : null;

    const upcomingTotals: CurrencyTotals = {};
    for (const c of commissions) addTo(upcomingTotals, c.currency, c.commissionAmount);
    for (const c of charges) addTo(upcomingTotals, c.currency, c.amount);
    if (currentPlan) addTo(upcomingTotals, currentPlan.currency, currentPlan.priceMonthly);

    return {
      canManage: true,
      pendingCount: commissions.length + charges.length + (currentPlan ? 1 : 0) + settlements.length,
      unsettledCommissions: commissions.map((c) => ({
        id: c.id,
        request: c.request,
        baseAmount: c.baseAmount,
        ratePercent: c.ratePercentSnapshot,
        amount: c.commissionAmount,
        currency: c.currency,
        generatedAt: c.generatedAt,
      })),
      currentPlan,
      unsettledCharges: charges.map((c) => ({
        id: c.id,
        description: c.description,
        amount: c.amount,
        currency: c.currency,
        periodCode: c.periodCode,
      })),
      unpaidSettlements: settlements.map((s) => ({ ...s, periodCode: s.period?.code ?? null })),
      upcomingTotals,
    };
  }

  // ---- ATAR (admin) ----

  async getFeeSettings(user: AuthUser) {
    this.assertAdmin(user);
    const settings = await this.prisma.billingSettings.findUnique({ where: { id: 'default' } });
    const rule = settings?.defaultRuleId
      ? await this.prisma.billingRule.findUnique({ where: { id: settings.defaultRuleId } })
      : null;
    return {
      isEnabled: settings?.isEnabled !== false,
      platformFeePercent: rule?.ratePercent ?? null,
      platformRuleLabel: rule?.label ?? null,
      sellerCommissionPercent: settings?.sellerCommissionPercent ?? 1,
      sellerCommissionOptions: [...SELLER_COMMISSION_OPTIONS],
      buyerBonusPercent: settings?.buyerBonusPercent ?? 0,
    };
  }

  async updateFeeSettings(
    user: AuthUser,
    dto: { sellerCommissionPercent?: number; buyerBonusPercent?: number },
  ) {
    this.assertAdmin(user);
    const { sellerCommissionPercent, buyerBonusPercent } = dto;
    if (sellerCommissionPercent === undefined && buyerBonusPercent === undefined) {
      throw new BadRequestException('No hay cambios para guardar.');
    }
    if (
      sellerCommissionPercent !== undefined &&
      !(SELLER_COMMISSION_OPTIONS as readonly number[]).includes(sellerCommissionPercent)
    ) {
      throw new BadRequestException('La comisión del vendedor debe ser 0,5% o 1%.');
    }
    const previous = await this.prisma.billingSettings.findUnique({ where: { id: 'default' } });
    const data = {
      ...(sellerCommissionPercent !== undefined ? { sellerCommissionPercent } : {}),
      ...(buyerBonusPercent !== undefined ? { buyerBonusPercent } : {}),
    };
    await this.prisma.$transaction([
      this.prisma.billingSettings.upsert({
        where: { id: 'default' },
        create: { id: 'default', ...data },
        update: data,
      }),
      this.prisma.billingAuditLog.create({
        data: {
          actorUserId: user.userId,
          action:
            buyerBonusPercent !== undefined && sellerCommissionPercent === undefined
              ? 'BUYER_BONUS_PERCENT_UPDATED'
              : 'SELLER_COMMISSION_PERCENT_UPDATED',
          entity: 'BillingSettings',
          entityId: 'default',
          previousValue: {
            sellerCommissionPercent: previous?.sellerCommissionPercent ?? 1,
            buyerBonusPercent: previous?.buyerBonusPercent ?? 0,
          },
          newValue: data,
        },
      }),
    ]);
    return this.getFeeSettings(user);
  }

  /**
   * Todo lo que pasa en la plataforma, operación por operación: comprador,
   * proveedor, vendedor, neto, comisión de ATAR, comisión del vendedor, precio
   * al cliente y en qué estado está cada cobro. Más los KPIs de ingresos.
   */
  async operations(
    user: AuthUser,
    query: { from?: string; to?: string; supplierCompanyId?: string },
  ) {
    this.assertAdmin(user);
    const from = parseDate(query.from);
    const to = parseDate(query.to);
    const quotes = await this.prisma.quote.findMany({
      where: {
        status: { not: QuoteStatus.DRAFT },
        ...(query.supplierCompanyId ? { supplierCompanyId: query.supplierCompanyId } : {}),
        ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 1000,
      include: {
        supplierCompany: { select: { id: true, name: true } },
        request: {
          select: {
            id: true,
            title: true,
            status: true,
            awardedQuoteId: true,
            buyerCompany: { select: { id: true, name: true } },
          },
        },
        sellerCommission: { select: { id: true, status: true, amount: true, paidAt: true } },
        billingCommissions: {
          select: { id: true, status: true, commissionAmount: true, settlementId: true },
        },
      },
    });

    const sellerIds = [...new Set(quotes.map((q) => q.sellerUserId).filter((id): id is string => Boolean(id)))];
    const sellers = sellerIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: sellerIds } },
          select: { id: true, firstName: true, lastName: true },
        })
      : [];
    const sellerNames = new Map(sellers.map((s) => [s.id, fullName(s)]));

    const summary = {
      quotesCount: 0,
      awardedCount: 0,
      completedCount: 0,
      /** Volumen cotizado (precio al cliente). */
      quotedVolume: {} as CurrencyTotals,
      /** GMV: operaciones cerradas (COMPLETED), a precio de cliente. */
      gmv: {} as CurrencyTotals,
      /** Comisión de ATAR ya generada (operaciones cerradas). */
      platformFeesEarned: {} as CurrencyTotals,
      /** Comisión de ATAR de operaciones adjudicadas aún no cerradas. */
      platformFeesProjected: {} as CurrencyTotals,
      /** Comisión de ATAR ya cobrada (liquidaciones pagadas). */
      platformFeesCollected: {} as CurrencyTotals,
      sellerFeesPending: {} as CurrencyTotals,
      sellerFeesPaid: {} as CurrencyTotals,
    };

    const items = quotes.map((quote) => {
      const isAwarded = quote.request.awardedQuoteId === quote.id;
      const isCompleted = isAwarded && quote.request.status === RequestStatus.COMPLETED;
      const platformCommission = quote.billingCommissions.find(
        (c) => c.status !== CommissionStatus.VOID,
      );
      const gross = quote.amount ?? null;
      const net = quote.netAmount ?? gross;
      const platformFee =
        quote.platformFeeAmount ?? platformCommission?.commissionAmount ?? null;

      summary.quotesCount += 1;
      addTo(summary.quotedVolume, quote.currency, gross);
      if (isAwarded) {
        summary.awardedCount += 1;
        if (isCompleted) {
          summary.completedCount += 1;
          addTo(summary.gmv, quote.currency, gross);
        } else if (quote.request.status !== RequestStatus.CANCELLED) {
          addTo(summary.platformFeesProjected, quote.currency, platformFee);
        }
      }
      if (platformCommission) {
        addTo(summary.platformFeesEarned, quote.currency, platformCommission.commissionAmount);
        if (platformCommission.status === CommissionStatus.PAID) {
          addTo(summary.platformFeesCollected, quote.currency, platformCommission.commissionAmount);
        }
      }
      if (quote.sellerCommission && quote.sellerCommission.status !== SellerCommissionStatus.VOID) {
        addTo(
          quote.sellerCommission.status === SellerCommissionStatus.PAID
            ? summary.sellerFeesPaid
            : summary.sellerFeesPending,
          quote.currency,
          quote.sellerCommission.amount,
        );
      }

      return {
        quoteId: quote.id,
        quoteStatus: quote.status,
        createdAt: quote.createdAt,
        updatedAt: quote.updatedAt,
        request: {
          id: quote.request.id,
          title: quote.request.title,
          status: quote.request.status,
        },
        buyerCompany: quote.request.buyerCompany,
        supplierCompany: quote.supplierCompany,
        seller: quote.sellerUserId
          ? { id: quote.sellerUserId, name: sellerNames.get(quote.sellerUserId) ?? null }
          : null,
        currency: quote.currency,
        netAmount: net,
        platformFeePercent: quote.platformFeePercent,
        platformFeeAmount: platformFee,
        sellerFeePercent: quote.sellerFeePercent,
        sellerFeeAmount: quote.sellerFeeAmount,
        grossAmount: gross,
        isAwarded,
        isCompleted,
        platformCommission: platformCommission
          ? {
              id: platformCommission.id,
              status: platformCommission.status,
              amount: platformCommission.commissionAmount,
              settled: Boolean(platformCommission.settlementId),
            }
          : null,
        sellerCommission: quote.sellerCommission,
      };
    });

    // Planes de posicionamiento: ingreso recurrente.
    const subscriptions = await this.prisma.positioningSubscription.findMany({
      where: { status: PositioningSubscriptionStatus.ACTIVE },
      select: { priceMonthly: true, currency: true },
    });
    const plansMrr: CurrencyTotals = {};
    for (const sub of subscriptions) addTo(plansMrr, sub.currency, sub.priceMonthly);

    return {
      summary: { ...summary, activePlans: subscriptions.length, plansMrr },
      items,
    };
  }
}
