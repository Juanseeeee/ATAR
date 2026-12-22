import { ForbiddenException, Injectable } from '@nestjs/common';
import { CommissionStatus, Prisma, RequestStatus } from '@prisma/client';
import { AuthUser } from '../auth/auth-user.interface';
import { isPlatformAdmin } from '../common/workspace.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  buildOrderLines,
  computeTracking,
  TRACKING_STATE_LABEL,
} from './order-tracking';
import { TraceService } from './trace.service';

const include = {
  items: true,
  buyerCompany: { select: { id: true, name: true, taxId: true } },
  awardedQuote: {
    include: {
      items: true,
      supplierCompany: { select: { id: true, name: true, taxId: true } },
    },
  },
  order: {
    include: {
      deliveries: { include: { items: true }, orderBy: { sequence: 'asc' } },
      invoices: { include: { items: true } },
    },
  },
} satisfies Prisma.RequestInclude;

type Totals = {
  currency: string;
  operations: number;
  confirmed: number;
  accepted: number;
  pending: number;
  commissionPotential: number;
  commissionGenerated: number;
  commissionPending: number;
  buyerBonus: number;
};

/**
 * Tablero de ATAR: todas las ordenes de compra con su cumplimiento, la
 * comision potencial / generada / pendiente y las alertas abiertas.
 */
@Injectable()
export class OperationsAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly trace: TraceService,
  ) {}

  async overview(user: AuthUser) {
    if (!isPlatformAdmin(user))
      throw new ForbiddenException('Solo para administradores de ATAR.');

    const requests = await this.prisma.request.findMany({
      where: {
        status: { in: [RequestStatus.ORDER_ISSUED, RequestStatus.COMPLETED] },
        order: { isNot: null },
        awardedQuoteId: { not: null },
      },
      include,
      orderBy: { updatedAt: 'desc' },
      take: 400,
    });
    const ids = requests.map((request) => request.id);
    const [commissions, credits] = await Promise.all([
      this.prisma.billingCommission.groupBy({
        by: ['requestId'],
        where: {
          requestId: { in: ids },
          status: { not: CommissionStatus.VOID },
        },
        _sum: { commissionAmount: true },
      }),
      this.prisma.buyerCredit.groupBy({
        by: ['requestId'],
        where: { requestId: { in: ids }, status: 'ACCRUED' },
        _sum: { amount: true },
      }),
    ]);
    const commissionBy = new Map(
      commissions.map((row) => [row.requestId, row._sum.commissionAmount ?? 0]),
    );
    const creditBy = new Map(
      credits.map((row) => [row.requestId, row._sum.amount ?? 0]),
    );

    const totals = new Map<string, Totals>();
    const rows = [];
    for (const request of requests) {
      const quote = request.awardedQuote!;
      const order = request.order!;
      const traceCode =
        request.traceCode ?? (await this.trace.ensureQuietly(request.id));
      const summary = computeTracking({
        lines: buildOrderLines(request, quote),
        deliveries: order.deliveries,
        invoices: order.invoices,
        fulfillmentStatus: order.fulfillmentStatus,
        requestStatus: request.status,
        promisedDate: order.promisedDate,
        currency: quote.currency,
        supplierTaxId: quote.supplierCompany.taxId,
        buyerTaxId: request.buyerCompany.taxId,
      });
      const rate = quote.platformFeePercent ?? null;
      const generated = commissionBy.get(request.id) ?? 0;
      const potential =
        rate !== null && summary.orderedNetValue !== null
          ? (summary.orderedNetValue * rate) / 100
          : generated;
      const orderValue = summary.orderedValue ?? quote.amount ?? 0;
      const bonus = creditBy.get(request.id) ?? 0;

      rows.push({
        requestId: request.id,
        traceCode,
        title: request.title,
        buyer: request.buyerCompany.name,
        supplier: quote.supplierCompany.name,
        currency: quote.currency,
        orderValue,
        receivedValue: summary.receivedValue,
        percent: summary.percent,
        state: summary.state,
        stateLabel: TRACKING_STATE_LABEL[summary.state],
        delayed: summary.delayed,
        commissionPotential: potential,
        commissionGenerated: generated,
        buyerBonus: bonus,
        alerts: summary.alerts.length,
        alertMessages: summary.alerts.slice(0, 4).map((alert) => alert.message),
        promisedDate: order.promisedDate,
        issuedAt: order.issuedAt,
      });

      const bucket = totals.get(quote.currency) ?? {
        currency: quote.currency,
        operations: 0,
        confirmed: 0,
        accepted: 0,
        pending: 0,
        commissionPotential: 0,
        commissionGenerated: 0,
        commissionPending: 0,
        buyerBonus: 0,
      };
      bucket.operations += 1;
      bucket.confirmed += orderValue;
      bucket.accepted += summary.receivedValue;
      // Lo cerrado con saldo ya no esta pendiente.
      bucket.pending +=
        request.status === RequestStatus.COMPLETED
          ? 0
          : Math.max(0, orderValue - summary.receivedValue);
      bucket.commissionGenerated += generated;
      bucket.commissionPotential +=
        request.status === RequestStatus.COMPLETED
          ? generated
          : Math.max(potential, generated);
      bucket.commissionPending +=
        request.status === RequestStatus.COMPLETED
          ? 0
          : Math.max(0, potential - generated);
      bucket.buyerBonus += bonus;
      totals.set(quote.currency, bucket);
    }

    return { rows, totals: Array.from(totals.values()) };
  }
}
