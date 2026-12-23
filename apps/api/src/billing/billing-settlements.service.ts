import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  BillingPeriodStatus,
  CommissionStatus,
  MembershipRole,
  NotificationType,
  Prisma,
  SettlementStatus,
} from '@prisma/client';
import { AuthUser } from '../auth/auth-user.interface';
import { isPlatformAdmin } from '../common/workspace.util';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  BILLING_COMPANY_HREF,
  BILLING_BLOCK_QUOTES_DAYS,
  BILLING_DUE_SOON_DAYS,
  BILLING_OVERDUE_ADMIN_DAYS,
  BILLING_OVERDUE_REMINDER_DAYS,
  BILLING_MANAGER_ROLES,
} from './billing.constants';
import { formatMoneyLabel, roundMoney } from './billing.util';

type PeriodWindow = { startsAt: Date; endsAt: Date; dueAt: Date };

@Injectable()
export class BillingSettlementsService {
  private readonly logger = new Logger(BillingSettlementsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Seguimiento de una liquidación vencida (una vez cada paso, con
   * FollowUpLog): recordatorio semanal al proveedor, aviso a los
   * administradores de ATAR a los 15 días y aviso de bloqueo a los 30.
   */
  private async overdueFollowUps(
    settlement: {
      id: string;
      companyId: string;
      documentNumber: string | null;
      grandTotal: number;
      currency: string;
    },
    due: Date,
    now: Date,
  ) {
    const days = Math.floor((now.getTime() - due.getTime()) / (24 * 60 * 60 * 1000));
    const amount = formatMoneyLabel(settlement.grandTotal, settlement.currency);
    const once = async (key: string) => {
      try {
        await this.prisma.followUpLog.create({ data: { key } });
        return true;
      } catch {
        return false;
      }
    };

    const week = Math.floor(days / BILLING_OVERDUE_REMINDER_DAYS);
    if (week >= 1 && days < BILLING_BLOCK_QUOTES_DAYS && (await once(`settlement-overdue:${settlement.id}:w${week}`))) {
      const left = BILLING_BLOCK_QUOTES_DAYS - days;
      await this.safeNotify(() =>
        this.notifications.createForCompany({
          companyId: settlement.companyId,
          roles: BILLING_MANAGER_ROLES,
          type: NotificationType.BILLING_SETTLEMENT_OVERDUE,
          title: `Recordatorio: liquidación ${settlement.documentNumber ?? ''} vencida`.trim(),
          detail: `La liquidación por ${amount} venció hace ${days} días. Si no se regulariza en ${left} ${left === 1 ? 'día' : 'días'}, no vas a poder enviar cotizaciones nuevas.`,
          href: BILLING_COMPANY_HREF,
          metadata: { settlementId: settlement.id, reminder: week },
        }),
      );
    }

    if (days >= BILLING_OVERDUE_ADMIN_DAYS && (await once(`settlement-overdue-admin:${settlement.id}`))) {
      const company = await this.prisma.company.findUnique({
        where: { id: settlement.companyId },
        select: { name: true },
      });
      const admins = await this.prisma.membership.findMany({
        where: { role: MembershipRole.ADMIN },
        select: { userId: true, companyId: true },
      });
      if (admins.length) {
        await this.safeNotify(() =>
          this.notifications.createForUsers({
            companyId: admins[0].companyId,
            userIds: Array.from(new Set(admins.map((admin) => admin.userId))),
            type: NotificationType.BILLING_SETTLEMENT_OVERDUE,
            title: `${company?.name ?? 'Un proveedor'} no pagó su liquidación`,
            detail: `La liquidación ${settlement.documentNumber ?? ''} por ${amount} lleva ${days} días vencida. A los ${BILLING_BLOCK_QUOTES_DAYS} días se bloquean sus cotizaciones nuevas.`,
            href: '/dashboard/admin/facturacion',
            metadata: { settlementId: settlement.id, admin: true },
          }),
        );
      }
    }

    if (days >= BILLING_BLOCK_QUOTES_DAYS && (await once(`settlement-blocked:${settlement.id}`))) {
      await this.safeNotify(() =>
        this.notifications.createForCompany({
          companyId: settlement.companyId,
          roles: BILLING_MANAGER_ROLES,
          type: NotificationType.BILLING_SETTLEMENT_OVERDUE,
          title: 'Cotizaciones bloqueadas por deuda',
          detail: `La liquidación por ${amount} lleva ${days} días vencida. Hasta regularizar el pago no podés enviar cotizaciones nuevas.`,
          href: BILLING_COMPANY_HREF,
          metadata: { settlementId: settlement.id, blocked: true },
        }),
      );
    }
  }

  private assertAdmin(user: AuthUser) {
    if (!isPlatformAdmin(user)) {
      throw new ForbiddenException(
        'Solo un administrador de ATAR puede operar la facturación.',
      );
    }
  }

  /** "2026-09" -> ventana del mes + fecha de vencimiento (fin de mes + dueDays). */
  private async periodWindow(code: string): Promise<PeriodWindow> {
    const match = /^(\d{4})-(\d{2})$/.exec(code);
    if (!match) {
      throw new BadRequestException(
        'El período debe tener formato YYYY-MM (ej. 2026-09).',
      );
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month < 1 || month > 12) {
      throw new BadRequestException('Mes inválido en el período.');
    }
    const settings = await this.prisma.billingSettings.findUnique({
      where: { id: 'default' },
    });
    const dueDays = settings?.dueDays ?? 15;

    const startsAt = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
    const endsAt = new Date(Date.UTC(year, month, 1, 0, 0, 0)); // exclusivo
    const dueAt = new Date(endsAt.getTime() + dueDays * 24 * 60 * 60 * 1000);
    return { startsAt, endsAt, dueAt };
  }

  private async writeAudit(
    user: AuthUser,
    action: string,
    entity: string,
    entityId: string,
    extra?: Record<string, unknown>,
  ) {
    await this.prisma.billingAuditLog.create({
      data: {
        actorUserId: user.userId,
        action,
        entity,
        entityId,
        newValue: (extra ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  /** Comisiones comisionables del período (cerradas en el mes, confirmadas, sin liquidar). */
  private async closableCommissions(window: PeriodWindow) {
    return this.prisma.billingCommission.findMany({
      where: {
        status: CommissionStatus.CONFIRMED,
        settlementId: null,
        generatedAt: { gte: window.startsAt, lt: window.endsAt },
      },
      include: { company: { select: { id: true, name: true } } },
      orderBy: { generatedAt: 'asc' },
    });
  }

  /**
   * Planes de posicionamiento a cobrar en el período: uno por empresa, el más
   * caro que haya estado activo algún día del mes (si cambió de plan, se cobra
   * el más alto; se cobra el mes completo). No persiste nada.
   */
  private async planChargeCandidates(window: PeriodWindow, code: string) {
    const [subscriptions, alreadySettled] = await Promise.all([
      this.prisma.positioningSubscription.findMany({
        where: {
          startedAt: { lt: window.endsAt },
          OR: [{ cancelledAt: null }, { cancelledAt: { gte: window.startsAt } }],
        },
        include: {
          plan: { select: { name: true } },
          company: { select: { id: true, name: true } },
        },
      }),
      this.prisma.billingCharge.findMany({
        where: { periodCode: code, settlementId: { not: null } },
        select: { companyId: true },
      }),
    ]);
    const settled = new Set(alreadySettled.map((c) => c.companyId));
    const best = new Map<string, (typeof subscriptions)[number]>();
    for (const sub of subscriptions) {
      if (settled.has(sub.companyId)) continue;
      const current = best.get(sub.companyId);
      if (!current || sub.priceMonthly > current.priceMonthly) {
        best.set(sub.companyId, sub);
      }
    }
    return [...best.values()].map((sub) => ({
      companyId: sub.companyId,
      companyName: sub.company.name,
      subscriptionId: sub.id,
      description: `Plan de posicionamiento ${sub.plan.name} — ${code}`,
      amount: roundMoney(sub.priceMonthly),
      currency: sub.currency,
    }));
  }

  /** Crea (idempotente) los cargos del período y devuelve los que faltan liquidar. */
  private async ensurePlanCharges(window: PeriodWindow, code: string) {
    const candidates = await this.planChargeCandidates(window, code);
    for (const candidate of candidates) {
      await this.prisma.billingCharge.upsert({
        where: {
          companyId_periodCode: { companyId: candidate.companyId, periodCode: code },
        },
        create: {
          companyId: candidate.companyId,
          subscriptionId: candidate.subscriptionId,
          periodCode: code,
          description: candidate.description,
          amount: candidate.amount,
          currency: candidate.currency,
        },
        // Aún sin liquidar: refleja el plan más alto del mes.
        update: {
          subscriptionId: candidate.subscriptionId,
          description: candidate.description,
          amount: candidate.amount,
          currency: candidate.currency,
        },
      });
    }
    return this.prisma.billingCharge.findMany({
      where: { periodCode: code, settlementId: null },
      include: { company: { select: { id: true, name: true } } },
    });
  }

  /**
   * Vista previa: qué va a cobrar ATAR en el período, agrupado por empresa+moneda.
   * No persiste nada.
   */
  async preview(user: AuthUser, code: string) {
    this.assertAdmin(user);
    const window = await this.periodWindow(code);
    const commissions = await this.closableCommissions(window);

    const groups = new Map<
      string,
      {
        companyId: string;
        companyName: string;
        currency: string;
        payer: string;
        operationsCount: number;
        baseTotal: number;
        commissionTotal: number;
        chargesTotal: number;
        charges: { description: string; amount: number }[];
        commissions: {
          requestId: string;
          generatedAt: Date;
          baseAmount: number;
          commissionAmount: number;
        }[];
      }
    >();

    for (const c of commissions) {
      const key = `${c.companyId}__${c.currency}`;
      const group = groups.get(key) ?? {
        companyId: c.companyId,
        companyName: c.company.name,
        currency: c.currency,
        payer: c.payer,
        operationsCount: 0,
        baseTotal: 0,
        commissionTotal: 0,
        chargesTotal: 0,
        charges: [],
        commissions: [],
      };
      group.operationsCount += 1;
      group.baseTotal = roundMoney(group.baseTotal + c.baseAmount);
      group.commissionTotal = roundMoney(
        group.commissionTotal + c.commissionAmount,
      );
      group.commissions.push({
        requestId: c.requestId,
        generatedAt: c.generatedAt,
        baseAmount: c.baseAmount,
        commissionAmount: c.commissionAmount,
      });
      groups.set(key, group);
    }

    for (const charge of await this.planChargeCandidates(window, code)) {
      const key = `${charge.companyId}__${charge.currency}`;
      const group = groups.get(key) ?? {
        companyId: charge.companyId,
        companyName: charge.companyName,
        currency: charge.currency,
        payer: 'SUPPLIER',
        operationsCount: 0,
        baseTotal: 0,
        commissionTotal: 0,
        chargesTotal: 0,
        charges: [],
        commissions: [],
      };
      group.chargesTotal = roundMoney(group.chargesTotal + charge.amount);
      group.charges.push({ description: charge.description, amount: charge.amount });
      groups.set(key, group);
    }

    return {
      period: code,
      window,
      settlements: [...groups.values()],
      totalCommission: roundMoney(
        [...groups.values()].reduce((sum, g) => sum + g.commissionTotal, 0),
      ),
      totalCharges: roundMoney(
        [...groups.values()].reduce((sum, g) => sum + g.chargesTotal, 0),
      ),
    };
  }

  /**
   * Genera (idempotente) las liquidaciones del período. Re-ejecutar no duplica:
   * las comisiones ya liquidadas no vuelven a entrar y las liquidaciones se
   * identifican por (período, empresa, moneda).
   */
  async generate(user: AuthUser, code: string) {
    this.assertAdmin(user);
    const window = await this.periodWindow(code);

    const period = await this.prisma.billingPeriod.upsert({
      where: { code },
      create: {
        code,
        startsAt: window.startsAt,
        endsAt: window.endsAt,
        dueAt: window.dueAt,
        status: BillingPeriodStatus.PROCESSING,
      },
      update: { status: BillingPeriodStatus.PROCESSING, dueAt: window.dueAt },
    });

    const commissions = await this.closableCommissions(window);
    const charges = await this.ensurePlanCharges(window, code);

    // Agrupar por empresa + moneda: comisiones de operaciones y cargos fijos.
    const groups = new Map<
      string,
      {
        companyId: string;
        currency: string;
        payer: (typeof commissions)[number]['payer'];
        commissions: typeof commissions;
        charges: typeof charges;
      }
    >();
    const groupFor = (companyId: string, currency: string) => {
      const key = `${companyId}__${currency}`;
      const group = groups.get(key) ?? {
        companyId,
        currency,
        payer: 'SUPPLIER' as (typeof commissions)[number]['payer'],
        commissions: [],
        charges: [],
      };
      groups.set(key, group);
      return group;
    };
    for (const c of commissions) {
      const group = groupFor(c.companyId, c.currency);
      group.payer = c.payer;
      group.commissions.push(c);
    }
    for (const charge of charges) {
      groupFor(charge.companyId, charge.currency).charges.push(charge);
    }

    let seq = await this.prisma.billingSettlement.count({
      where: { periodId: period.id },
    });
    const createdOrUpdated: string[] = [];
    let skipped = 0;

    for (const group of groups.values()) {
      const first = group;
      const existing = await this.prisma.billingSettlement.findUnique({
        where: {
          periodId_companyId_currency: {
            periodId: period.id,
            companyId: first.companyId,
            currency: first.currency,
          },
        },
      });

      if (existing && existing.status !== SettlementStatus.DRAFT) {
        // Ya emitida/pagada: no se le agregan comisiones nuevas (requeriría ajuste).
        this.logger.warn(
          `Liquidación ${existing.documentNumber} ya ${existing.status}; ${group.commissions.length} comisión(es) y ${group.charges.length} cargo(s) nuevo(s) quedan sin liquidar.`,
        );
        skipped += group.commissions.length + group.charges.length;
        continue;
      }

      const commissionIds = group.commissions.map((c) => c.id);
      const chargeIds = group.charges.map((c) => c.id);

      await this.prisma.$transaction(async (tx) => {
        let settlementId = existing?.id;
        let documentNumber = existing?.documentNumber;
        if (!settlementId) {
          seq += 1;
          documentNumber = `ATAR-${code}-${String(seq).padStart(6, '0')}`;
          const created = await tx.billingSettlement.create({
            data: {
              periodId: period.id,
              companyId: first.companyId,
              currency: first.currency,
              payer: first.payer,
              status: SettlementStatus.DRAFT,
              dueAt: window.dueAt,
              documentNumber,
            },
          });
          settlementId = created.id;
        }

        // Vincular comisiones a la liquidación y marcarlas INVOICED.
        await tx.billingCommission.updateMany({
          where: { id: { in: commissionIds } },
          data: {
            settlementId,
            periodId: period.id,
            status: CommissionStatus.INVOICED,
          },
        });

        await tx.billingCharge.updateMany({
          where: { id: { in: chargeIds } },
          data: { settlementId },
        });

        // Recalcular totales desde TODAS las comisiones y cargos de la liquidación.
        const all = await tx.billingCommission.findMany({
          where: { settlementId },
        });
        const allCharges = await tx.billingCharge.findMany({
          where: { settlementId },
        });
        const chargesTotal = roundMoney(allCharges.reduce((sum, c) => sum + c.amount, 0));
        const adjustments = await tx.billingAdjustment.findMany({
          where: { settlementId },
        });
        const baseTotal = roundMoney(all.reduce((s, c) => s + c.baseAmount, 0));
        const commissionTotal = roundMoney(
          all.reduce((s, c) => s + c.commissionAmount, 0),
        );
        const adjustmentsTotal = roundMoney(
          adjustments.reduce((s, a) => s + a.amount, 0),
        );
        await tx.billingSettlement.update({
          where: { id: settlementId },
          data: {
            operationsCount: all.length,
            baseTotal,
            commissionTotal,
            adjustmentsTotal,
            chargesTotal,
            grandTotal: roundMoney(commissionTotal + chargesTotal + adjustmentsTotal),
          },
        });

        createdOrUpdated.push(documentNumber!);
      });
    }

    await this.prisma.billingPeriod.update({
      where: { id: period.id },
      data: { status: BillingPeriodStatus.GENERATED, generatedAt: new Date() },
    });

    await this.writeAudit(
      user,
      'BILLING_GENERATE',
      'BillingPeriod',
      period.id,
      {
        code,
        settlements: createdOrUpdated.length,
        commissions: commissions.length,
        charges: charges.length,
        skipped,
      },
    );

    return {
      period: code,
      settlements: createdOrUpdated,
      settlementsCount: createdOrUpdated.length,
      commissionsProcessed: commissions.length,
      chargesProcessed: charges.length,
      skipped,
    };
  }

  /** Emite las liquidaciones DRAFT del período (las vuelve visibles/cobrables). */
  async issue(user: AuthUser, code: string) {
    this.assertAdmin(user);
    const period = await this.prisma.billingPeriod.findUnique({
      where: { code },
    });
    if (!period) {
      throw new BadRequestException(
        'El período no existe o no fue generado todavía.',
      );
    }

    const now = new Date();

    // Las que se emiten en esta corrida (DRAFT -> ISSUED). Se leen antes para
    // poder notificar solo a las empresas que recién reciben su liquidación.
    const toIssue = await this.prisma.billingSettlement.findMany({
      where: { periodId: period.id, status: SettlementStatus.DRAFT },
    });

    const result = await this.prisma.billingSettlement.updateMany({
      where: { periodId: period.id, status: SettlementStatus.DRAFT },
      data: {
        status: SettlementStatus.ISSUED,
        issuedAt: now,
        dueAt: period.dueAt,
      },
    });

    await this.prisma.billingPeriod.update({
      where: { id: period.id },
      data: { status: BillingPeriodStatus.ISSUED },
    });

    await this.writeAudit(user, 'BILLING_ISSUE', 'BillingPeriod', period.id, {
      code,
      issued: result.count,
    });

    // Fase 8: avisar a cada empresa que ya puede ver y pagar su liquidación.
    for (const settlement of toIssue) {
      await this.safeNotify(() =>
        this.notifications.createForCompany({
          companyId: settlement.companyId,
          roles: BILLING_MANAGER_ROLES,
          type: NotificationType.BILLING_SETTLEMENT_ISSUED,
          title: `Nueva liquidación ${settlement.documentNumber}`,
          detail: `Se emitió la liquidación de comisión del período ${code} por ${formatMoneyLabel(
            settlement.grandTotal,
            settlement.currency,
          )}. Vence el ${this.dateLabel(period.dueAt)}.`,
          href: BILLING_COMPANY_HREF,
          metadata: { settlementId: settlement.id, period: code },
        }),
      );
    }

    return { period: code, issued: result.count };
  }

  /**
   * Recordatorios de vencimiento (Fase 8). Pensado para disparo manual del
   * admin o un cron futuro. Es idempotente: cada liquidación se avisa una sola
   * vez por transición (campos `dueSoonNotifiedAt` / `overdueNotifiedAt`), y las
   * que pasaron su vencimiento se marcan `OVERDUE`.
   */
  async runDueReminders(user: AuthUser) {
    this.assertAdmin(user);
    const now = new Date();
    const soonThreshold = new Date(
      now.getTime() + BILLING_DUE_SOON_DAYS * 24 * 60 * 60 * 1000,
    );

    // Solo liquidaciones cobrables (emitidas o con pago parcial) y con vencimiento.
    const open = await this.prisma.billingSettlement.findMany({
      where: {
        status: {
          in: [
            SettlementStatus.ISSUED,
            SettlementStatus.PARTIALLY_PAID,
            SettlementStatus.OVERDUE,
          ],
        },
        dueAt: { not: null },
      },
    });

    let dueSoon = 0;
    let overdue = 0;

    for (const settlement of open) {
      const due = settlement.dueAt!;

      // Vencida: marca OVERDUE (si no lo estaba) y avisa una vez; después,
      // recordatorio cada 7 días, aviso a ATAR a los 15 y bloqueo a los 30.
      if (due < now) {
        await this.overdueFollowUps(settlement, due, now);
        if (settlement.status !== SettlementStatus.OVERDUE) {
          await this.prisma.billingSettlement.update({
            where: { id: settlement.id },
            data: { status: SettlementStatus.OVERDUE },
          });
        }
        if (!settlement.overdueNotifiedAt) {
          await this.prisma.billingSettlement.update({
            where: { id: settlement.id },
            data: { overdueNotifiedAt: now },
          });
          await this.safeNotify(() =>
            this.notifications.createForCompany({
              companyId: settlement.companyId,
              roles: BILLING_MANAGER_ROLES,
              type: NotificationType.BILLING_SETTLEMENT_OVERDUE,
              title: `Liquidación vencida ${settlement.documentNumber}`,
              detail: `La liquidación por ${formatMoneyLabel(
                settlement.grandTotal,
                settlement.currency,
              )} venció el ${this.dateLabel(due)}. Regularizá el pago para evitar la suspensión del servicio.`,
              href: BILLING_COMPANY_HREF,
              metadata: { settlementId: settlement.id },
            }),
          );
          overdue += 1;
        }
        continue;
      }

      // Por vencer: dentro de la ventana y todavía sin aviso.
      if (due <= soonThreshold && !settlement.dueSoonNotifiedAt) {
        await this.prisma.billingSettlement.update({
          where: { id: settlement.id },
          data: { dueSoonNotifiedAt: now },
        });
        await this.safeNotify(() =>
          this.notifications.createForCompany({
            companyId: settlement.companyId,
            roles: BILLING_MANAGER_ROLES,
            type: NotificationType.BILLING_SETTLEMENT_DUE_SOON,
            title: `Liquidación por vencer ${settlement.documentNumber}`,
            detail: `La liquidación por ${formatMoneyLabel(
              settlement.grandTotal,
              settlement.currency,
            )} vence el ${this.dateLabel(due)}.`,
            href: BILLING_COMPANY_HREF,
            metadata: { settlementId: settlement.id },
          }),
        );
        dueSoon += 1;
      }
    }

    await this.writeAudit(
      user,
      'BILLING_DUE_REMINDERS',
      'BillingSettlement',
      'batch',
      {
        scanned: open.length,
        dueSoon,
        overdue,
      },
    );

    return { scanned: open.length, dueSoon, overdue };
  }

  private dateLabel(value: Date | null) {
    if (!value) {
      return '—';
    }
    return new Intl.DateTimeFormat('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(value);
  }

  /** Las notificaciones son best-effort: nunca deben tumbar la operación de facturación. */
  private async safeNotify(run: () => Promise<unknown>) {
    try {
      await run();
    } catch (error) {
      this.logger.warn(
        error instanceof Error
          ? `No se pudo notificar: ${error.message}`
          : 'No se pudo notificar.',
      );
    }
  }
}
