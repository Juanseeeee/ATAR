import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  BillingPayer,
  BillingRule,
  CommissionStatus,
  CommissionType,
  MembershipRole,
  Prisma,
  SellerCommissionStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { computeCommission } from './billing.util';
import type { FeeRates } from './fees';

@Injectable()
export class BillingService implements OnModuleInit {
  private readonly logger = new Logger(BillingService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    // Best-effort: no tumbar el arranque si la DB está caída.
    try {
      await this.ensureDefaults();
    } catch (error) {
      this.logger.warn(
        `No se pudieron asegurar los defaults de billing: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Crea la configuración y la regla por defecto (1% al proveedor) si faltan. */
  async ensureDefaults() {
    const activeRules = await this.prisma.billingRule.count({ where: { isActive: true } });
    let defaultRuleId: string | undefined;
    if (activeRules === 0) {
      const rule = await this.prisma.billingRule.create({
        data: {
          version: 1,
          label: 'Success fee 1% (proveedor)',
          payer: BillingPayer.SUPPLIER,
          commissionType: CommissionType.SUCCESS_FEE,
          ratePercent: 1,
          isActive: true,
        },
      });
      defaultRuleId = rule.id;
      this.logger.log(`Regla de comisión por defecto creada (1% proveedor): ${rule.id}`);
    }

    await this.prisma.billingSettings.upsert({
      where: { id: 'default' },
      create: { id: 'default', defaultRuleId },
      update: defaultRuleId ? { defaultRuleId } : {},
    });
  }

  /**
   * Regla vigente para un contexto. Prioriza la más específica (empresa > moneda
   * > global) y, a igual especificidad, la de mayor `effectiveFrom`.
   */
  async getActiveRule(params: {
    payer: BillingPayer;
    currency: string;
    companyId: string;
    at?: Date;
  }): Promise<BillingRule | null> {
    const at = params.at ?? new Date();
    const candidates = await this.prisma.billingRule.findMany({
      where: {
        isActive: true,
        payer: params.payer,
        effectiveFrom: { lte: at },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: at } }],
        AND: [
          { OR: [{ currency: null }, { currency: params.currency }] },
          { OR: [{ scopeCompanyId: null }, { scopeCompanyId: params.companyId }] },
        ],
      },
      orderBy: [{ effectiveFrom: 'desc' }, { version: 'desc' }],
    });

    if (candidates.length === 0) {
      return null;
    }
    const score = (rule: BillingRule) =>
      (rule.scopeCompanyId ? 2 : 0) + (rule.currency ? 1 : 0);
    return candidates.slice().sort((a, b) => score(b) - score(a))[0];
  }

  /**
   * Las comisiones que se suman hoy al precio de una cotización de esta
   * empresa: la de ATAR (regla vigente) y la del vendedor (configuración
   * global), esta última solo si la venta tiene un vendedor a cargo.
   */
  async currentFeeRates(params: {
    supplierCompanyId: string;
    currency: string;
    hasSeller: boolean;
  }): Promise<FeeRates> {
    const settings = await this.prisma.billingSettings.findUnique({ where: { id: 'default' } });
    const enabled = settings?.isEnabled !== false;
    const rule = enabled
      ? await this.getActiveRule({
          payer: BillingPayer.SUPPLIER,
          currency: params.currency,
          companyId: params.supplierCompanyId,
        })
      : null;
    return {
      platformPercent: rule?.ratePercent ?? 0,
      sellerPercent: params.hasSeller ? (settings?.sellerCommissionPercent ?? 1) : 0,
    };
  }

  /**
   * Quién cobra la comisión de vendedor de una cotización: el vendedor que
   * cotiza o, si cotiza el dueño, el vendedor asignado. Solo cuenta quien
   * tiene rol de vendedor en la empresa: si atiende el dueño, no hay comisión
   * de vendedor.
   */
  async resolveQuoteSeller(params: {
    supplierCompanyId: string;
    requestId: string;
    quotingUserId: string;
  }): Promise<string | null> {
    const assignment = await this.prisma.requestAssignment.findUnique({
      where: {
        requestId_supplierCompanyId: {
          requestId: params.requestId,
          supplierCompanyId: params.supplierCompanyId,
        },
      },
      select: { sellerUserId: true },
    });
    const candidates = [params.quotingUserId, assignment?.sellerUserId].filter(
      (id): id is string => Boolean(id),
    );
    if (candidates.length === 0) return null;
    const sellers = await this.prisma.membership.findMany({
      where: {
        companyId: params.supplierCompanyId,
        role: MembershipRole.SELLER,
        userId: { in: candidates },
      },
      select: { userId: true },
    });
    const ids = new Set(sellers.map((m) => m.userId));
    return candidates.find((id) => ids.has(id)) ?? null;
  }

  /**
   * Registra (idempotente) la comisión del vendedor de una operación cerrada.
   * No la cobra ATAR: la empresa se la paga a su vendedor y la marca pagada.
   */
  async generateSellerCommission(requestId: string, receivedNetAmount?: number) {
    const existing = await this.prisma.sellerCommission.findUnique({ where: { requestId } });
    if (existing) return existing;

    const request = await this.prisma.request.findUnique({
      where: { id: requestId },
      include: { awardedQuote: true },
    });
    const quote = request?.awardedQuote;
    if (
      !quote?.sellerUserId ||
      !quote.sellerFeePercent ||
      typeof quote.sellerFeeAmount !== 'number' ||
      typeof quote.netAmount !== 'number'
    ) {
      return null;
    }

    try {
      return await this.prisma.sellerCommission.create({
        data: {
          requestId,
          quoteId: quote.id,
          supplierCompanyId: quote.supplierCompanyId,
          sellerUserId: quote.sellerUserId,
          // Con entregas parciales, sobre lo que efectivamente se recibio.
          baseAmount: receivedNetAmount ?? quote.netAmount,
          ratePercent: quote.sellerFeePercent,
          amount:
            receivedNetAmount !== undefined
              ? Math.round(receivedNetAmount * quote.sellerFeePercent) / 100
              : quote.sellerFeeAmount,
          currency: quote.currency,
          status: SellerCommissionStatus.PENDING,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.prisma.sellerCommission.findUnique({ where: { requestId } });
      }
      throw error;
    }
  }

  /**
   * Comisión de ATAR de UNA entrega recibida (entregas parciales). La base es
   * el neto del vendedor de lo aceptado por el comprador. Idempotente por
   * entrega: si el comprador corrige la recepción antes de que se liquide, se
   * recalcula; si ya se liquidó, queda como está (se ajusta con un ajuste).
   */
  async upsertDeliveryCommission(params: { requestId: string; deliveryId: string; baseAmount: number }) {
    const settings = await this.prisma.billingSettings.findUnique({ where: { id: 'default' } });
    if (settings && settings.isEnabled === false) return null;

    const key = {
      requestId_commissionType_deliveryKey: {
        requestId: params.requestId,
        commissionType: CommissionType.SUCCESS_FEE,
        deliveryKey: params.deliveryId,
      },
    };
    const existing = await this.prisma.billingCommission.findUnique({ where: key });
    if (existing && existing.status !== CommissionStatus.CONFIRMED && existing.status !== CommissionStatus.PENDING) {
      return existing;
    }

    const request = await this.prisma.request.findUnique({
      where: { id: params.requestId },
      include: { awardedQuote: true },
    });
    const quote = request?.awardedQuote;
    if (!request || !quote) return null;

    const rule = await this.getActiveRule({
      payer: BillingPayer.SUPPLIER,
      currency: quote.currency,
      companyId: quote.supplierCompanyId,
    });
    if (!rule) {
      this.logger.warn(`Sin regla de comisión vigente para la entrega ${params.deliveryId}; no se genera.`);
      return null;
    }
    const effectiveRule =
      typeof quote.platformFeePercent === 'number'
        ? { ...rule, ratePercent: quote.platformFeePercent, fixedAmount: null, minAmount: null, maxAmount: null }
        : rule;
    const { commissionAmount, ratePercentSnapshot, fixedAmountSnapshot } = computeCommission(
      params.baseAmount,
      effectiveRule,
    );

    if (params.baseAmount <= 0) {
      // Entrega rechazada entera: no hay comisión (si existía, se anula).
      return existing
        ? this.prisma.billingCommission.update({
            where: { id: existing.id },
            data: { status: CommissionStatus.VOID, voidedAt: new Date(), baseAmount: 0, commissionAmount: 0 },
          })
        : null;
    }

    const data = {
      baseAmount: params.baseAmount,
      ratePercentSnapshot,
      fixedAmountSnapshot,
      commissionAmount,
      currency: quote.currency,
      status: CommissionStatus.CONFIRMED,
      confirmedAt: new Date(),
      voidedAt: null,
    };
    if (existing) {
      return this.prisma.billingCommission.update({ where: { id: existing.id }, data });
    }
    try {
      return await this.prisma.billingCommission.create({
        data: {
          ...data,
          companyId: rule.payer === BillingPayer.SUPPLIER ? quote.supplierCompanyId : request.buyerCompanyId,
          requestId: params.requestId,
          quoteId: quote.id,
          ruleId: rule.id,
          ruleVersion: rule.version,
          commissionType: CommissionType.SUCCESS_FEE,
          payer: rule.payer,
          deliveryKey: params.deliveryId,
          metadata: { source: 'delivery.received', deliveryId: params.deliveryId } as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.prisma.billingCommission.findUnique({ where: key });
      }
      throw error;
    }
  }

  /**
   * Bonificación al comprador por una entrega recibida (la financia ATAR).
   * Solo si el % está activo; queda como saldo a favor del comprador.
   */
  async upsertBuyerCredit(params: {
    requestId: string;
    deliveryId: string;
    buyerCompanyId: string;
    baseAmount: number;
    currency: string;
  }) {
    const settings = await this.prisma.billingSettings.findUnique({ where: { id: 'default' } });
    const existing = await this.prisma.buyerCredit.findUnique({ where: { deliveryId: params.deliveryId } });
    const rate = existing?.ratePercent ?? settings?.buyerBonusPercent ?? 0;
    if (!existing && rate <= 0) return null;
    const amount = Math.round(params.baseAmount * rate) / 100;
    if (existing) {
      return this.prisma.buyerCredit.update({
        where: { id: existing.id },
        data: { baseAmount: params.baseAmount, amount, status: amount > 0 ? 'ACCRUED' : 'VOID' },
      });
    }
    if (params.baseAmount <= 0) return null;
    try {
      return await this.prisma.buyerCredit.create({
        data: {
          buyerCompanyId: params.buyerCompanyId,
          requestId: params.requestId,
          deliveryId: params.deliveryId,
          baseAmount: params.baseAmount,
          ratePercent: rate,
          amount,
          currency: params.currency,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.prisma.buyerCredit.findUnique({ where: { deliveryId: params.deliveryId } });
      }
      throw error;
    }
  }

  /**
   * Genera (idempotente) la comisión de una operación cerrada. 1 operación → 0/1
   * comisión principal. Se llama cuando la Request pasa a COMPLETED.
   */
  async generateCommissionForClosedRequest(requestId: string) {
    // La del vendedor no depende de que ATAR tenga activado su cobro.
    await this.generateSellerCommission(requestId).catch((error: unknown) =>
      this.logger.warn(
        `No se pudo registrar la comisión de vendedor de ${requestId}: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );

    const settings = await this.prisma.billingSettings.findUnique({ where: { id: 'default' } });
    if (settings && settings.isEnabled === false) {
      return null;
    }

    // Idempotencia: si ya existe la comisión de esta operación, no se recrea.
    const existing = await this.prisma.billingCommission.findUnique({
      where: {
        requestId_commissionType_deliveryKey: {
          requestId,
          commissionType: CommissionType.SUCCESS_FEE,
          deliveryKey: 'ALL',
        },
      },
    });
    if (existing) {
      return existing;
    }

    const request = await this.prisma.request.findUnique({
      where: { id: requestId },
      include: { awardedQuote: true },
    });
    if (!request?.awardedQuote || typeof request.awardedQuote.amount !== 'number') {
      // Sin cotización adjudicada o sin monto no hay base comisionable.
      return null;
    }

    const currency = request.awardedQuote.currency;
    // El pagador depende de la regla; se resuelve con una regla "candidata" de
    // proveedor para conocer el payer, luego se confirma la empresa.
    const rule = await this.getActiveRule({
      payer: BillingPayer.SUPPLIER,
      currency,
      companyId: request.awardedQuote.supplierCompanyId,
    });
    if (!rule) {
      this.logger.warn(`Sin regla de comisión vigente para la operación ${requestId}; no se genera.`);
      return null;
    }

    const payerCompanyId =
      rule.payer === BillingPayer.SUPPLIER
        ? request.awardedQuote.supplierCompanyId
        : request.buyerCompanyId;

    // Con el modelo de comisiones en el precio, la base es el neto del
    // vendedor y el % es el que se le sumó al cliente al cotizar (congelado en
    // la cotización). Cotizaciones anteriores: el monto total y la regla.
    const quote = request.awardedQuote;
    const base = quote.netAmount ?? request.awardedQuote.amount;
    const effectiveRule =
      typeof quote.platformFeePercent === 'number'
        ? // Se cobra exactamente lo que se le sumó al cliente (sin mínimos ni topes).
          { ...rule, ratePercent: quote.platformFeePercent, fixedAmount: null, minAmount: null, maxAmount: null }
        : rule;
    const { commissionAmount, ratePercentSnapshot, fixedAmountSnapshot } = computeCommission(
      base,
      effectiveRule,
    );

    try {
      return await this.prisma.billingCommission.create({
        data: {
          companyId: payerCompanyId,
          requestId,
          quoteId: request.awardedQuote.id,
          ruleId: rule.id,
          ruleVersion: rule.version,
          commissionType: CommissionType.SUCCESS_FEE,
          payer: rule.payer,
          baseAmount: base,
          ratePercentSnapshot,
          fixedAmountSnapshot,
          commissionAmount,
          currency,
          // La operación ya está cerrada (COMPLETED): la comisión nace confirmada.
          status: CommissionStatus.CONFIRMED,
          confirmedAt: new Date(),
          metadata: { source: 'request.completed' } as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      // Carrera: otra ejecución ya la creó (unique). Se devuelve la existente.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.prisma.billingCommission.findUnique({
          where: {
            requestId_commissionType_deliveryKey: {
          requestId,
          commissionType: CommissionType.SUCCESS_FEE,
          deliveryKey: 'ALL',
        },
          },
        });
      }
      throw error;
    }
  }
}
