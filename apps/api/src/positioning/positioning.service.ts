import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import {
  MembershipRole,
  NotificationType,
  PositioningSubscriptionStatus,
  Prisma,
} from '@prisma/client';
import type { AuthUser } from '../auth/auth-user.interface';
import { roundMoney } from '../billing/billing.util';
import { isPlatformAdmin, resolveSupplierWorkspace } from '../common/workspace.util';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { UpdatePositioningPlanDto } from './dto/positioning.dto';
import { DEFAULT_POSITIONING_PLANS, MAX_PROMOTED_SLOTS } from './positioning-plans';

const PLANS_HREF = '/dashboard/proveedor/posicionamiento';

/**
 * Posicionamiento pago: la empresa contrata un plan mensual que la sube en
 * ATARIA y en el directorio (con la etiqueta "Destacado"). Se cobra como
 * cargo fijo en la liquidacion mensual de ATAR (BillingSettlementsService).
 */
@Injectable()
export class PositioningService implements OnModuleInit {
  private readonly logger = new Logger(PositioningService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async onModuleInit() {
    try {
      await this.ensureDefaultPlans();
    } catch (error) {
      this.logger.warn(
        `No se pudieron asegurar los planes de posicionamiento: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Crea los 3 planes la primera vez; despues los edita ATAR. */
  async ensureDefaultPlans() {
    const count = await this.prisma.positioningPlan.count();
    if (count > 0) return;
    await this.prisma.positioningPlan.createMany({
      data: DEFAULT_POSITIONING_PLANS.map((plan) => ({ ...plan, features: [...plan.features] })),
      skipDuplicates: true,
    });
    this.logger.log('Planes de posicionamiento por defecto creados.');
  }

  /** Nivel de plan activo de cada empresa (0 = sin plan). */
  async activeTiers(): Promise<Map<string, number>> {
    const subscriptions = await this.prisma.positioningSubscription.findMany({
      where: { status: PositioningSubscriptionStatus.ACTIVE },
      select: { companyId: true, plan: { select: { tier: true } } },
    });
    const tiers = new Map<string, number>();
    for (const sub of subscriptions) {
      tiers.set(sub.companyId, Math.max(tiers.get(sub.companyId) ?? 0, sub.plan.tier));
    }
    return tiers;
  }

  private activeSubscription(companyId: string) {
    return this.prisma.positioningSubscription.findFirst({
      where: { companyId, status: PositioningSubscriptionStatus.ACTIVE },
      include: { plan: true },
      orderBy: { startedAt: 'desc' },
    });
  }

  /** Lo que ve la empresa: los planes, el suyo y si puede contratar. */
  async overview(user: AuthUser, activeCompanyId?: string) {
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    const [plans, current, company] = await Promise.all([
      this.prisma.positioningPlan.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
      }),
      this.activeSubscription(workspace.companyId),
      this.prisma.company.findUnique({
        where: { id: workspace.companyId },
        select: { name: true },
      }),
    ]);
    return {
      companyName: company?.name ?? null,
      canManage: workspace.isManager,
      maxPromotedSlots: MAX_PROMOTED_SLOTS,
      plans: plans.map((plan) => ({
        id: plan.id,
        code: plan.code,
        name: plan.name,
        tagline: plan.tagline,
        tier: plan.tier,
        priceMonthly: plan.priceMonthly,
        currency: plan.currency,
        features: plan.features,
      })),
      current: current
        ? {
            subscriptionId: current.id,
            planId: current.planId,
            planName: current.plan.name,
            tier: current.plan.tier,
            priceMonthly: current.priceMonthly,
            currency: current.currency,
            startedAt: current.startedAt,
          }
        : null,
    };
  }

  /** Contrata (o cambia) el plan de la empresa. Solo el dueño o gerente. */
  async subscribe(user: AuthUser, planId: string, activeCompanyId?: string) {
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    if (!workspace.isManager) {
      throw new ForbiddenException('Solo el dueño o gerente de la empresa puede contratar un plan.');
    }
    const plan = await this.prisma.positioningPlan.findUnique({ where: { id: planId } });
    if (!plan || !plan.isActive) {
      throw new NotFoundException('Ese plan no está disponible.');
    }
    const current = await this.activeSubscription(workspace.companyId);
    if (current?.planId === plan.id) {
      return this.overview(user, activeCompanyId);
    }

    await this.prisma.$transaction(async (tx) => {
      if (current) {
        await tx.positioningSubscription.update({
          where: { id: current.id },
          data: {
            status: PositioningSubscriptionStatus.CANCELLED,
            cancelledAt: new Date(),
            cancelledByUserId: user.userId,
          },
        });
      }
      const created = await tx.positioningSubscription.create({
        data: {
          companyId: workspace.companyId,
          planId: plan.id,
          priceMonthly: plan.priceMonthly,
          currency: plan.currency,
          createdByUserId: user.userId,
        },
      });
      await tx.billingAuditLog.create({
        data: {
          actorUserId: user.userId,
          action: current ? 'POSITIONING_PLAN_CHANGED' : 'POSITIONING_PLAN_SUBSCRIBED',
          entity: 'PositioningSubscription',
          entityId: created.id,
          previousValue: current
            ? ({ planId: current.planId, plan: current.plan.name } as Prisma.InputJsonValue)
            : undefined,
          newValue: {
            companyId: workspace.companyId,
            planId: plan.id,
            plan: plan.name,
            priceMonthly: plan.priceMonthly,
            currency: plan.currency,
          } as Prisma.InputJsonValue,
        },
      });
    });

    await this.notifyAdmins(
      workspace.companyId,
      `${await this.companyName(workspace.companyId)} contrató el plan ${plan.name}`,
      `${plan.currency} ${plan.priceMonthly} por mes${current ? ` (antes tenía ${current.plan.name})` : ''}.`,
    );
    return this.overview(user, activeCompanyId);
  }

  /** Da de baja el plan: deja de cobrarse desde el mes siguiente. */
  async cancel(user: AuthUser, activeCompanyId?: string) {
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    if (!workspace.isManager) {
      throw new ForbiddenException('Solo el dueño o gerente de la empresa puede dar de baja el plan.');
    }
    const current = await this.activeSubscription(workspace.companyId);
    if (!current) {
      throw new BadRequestException('La empresa no tiene un plan activo.');
    }
    await this.prisma.positioningSubscription.update({
      where: { id: current.id },
      data: {
        status: PositioningSubscriptionStatus.CANCELLED,
        cancelledAt: new Date(),
        cancelledByUserId: user.userId,
      },
    });
    await this.prisma.billingAuditLog.create({
      data: {
        actorUserId: user.userId,
        action: 'POSITIONING_PLAN_CANCELLED',
        entity: 'PositioningSubscription',
        entityId: current.id,
        previousValue: { plan: current.plan.name } as Prisma.InputJsonValue,
      },
    });
    await this.notifyAdmins(
      workspace.companyId,
      `${await this.companyName(workspace.companyId)} dio de baja el plan ${current.plan.name}`,
      'Deja de cobrarse desde el mes siguiente.',
    );
    return this.overview(user, activeCompanyId);
  }

  /** Un vendedor le sugiere a su empresa contratar un plan. */
  async suggestToCompany(user: AuthUser, planId: string | undefined, activeCompanyId?: string) {
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    const [seller, plan] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: user.userId },
        select: { firstName: true, lastName: true },
      }),
      planId ? this.prisma.positioningPlan.findUnique({ where: { id: planId } }) : null,
    ]);
    const name = seller ? `${seller.firstName} ${seller.lastName}`.trim() : 'Un vendedor';
    await this.notifications.createForCompany({
      companyId: workspace.companyId,
      roles: [MembershipRole.SUPPLIER, MembershipRole.ADMIN],
      excludeUserId: user.userId,
      type: NotificationType.POSITIONING_UPDATED,
      title: `${name} sugiere posicionar a la empresa`,
      detail: plan
        ? `Propone el plan ${plan.name} (${plan.currency} ${plan.priceMonthly}/mes) para aparecer entre las primeras opciones de ATARIA.`
        : 'Propone contratar un plan para aparecer entre las primeras opciones de ATARIA.',
      href: PLANS_HREF,
      metadata: { planId: plan?.id ?? null, sellerUserId: user.userId },
    });
    return { notified: true };
  }

  // ---- Panel de ATAR ----

  private assertAdmin(user: AuthUser) {
    if (!isPlatformAdmin(user)) {
      throw new ForbiddenException('Solo ATAR puede ver esta información.');
    }
  }

  /** Planes, empresas suscriptas e ingreso mensual recurrente (MRR) por moneda. */
  async adminOverview(user: AuthUser) {
    this.assertAdmin(user);
    const [plans, subscriptions, charges] = await Promise.all([
      this.prisma.positioningPlan.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.positioningSubscription.findMany({
        include: {
          plan: { select: { name: true, tier: true } },
          company: { select: { id: true, name: true, city: true } },
        },
        orderBy: { startedAt: 'desc' },
        take: 500,
      }),
      this.prisma.billingCharge.groupBy({
        by: ['currency'],
        _sum: { amount: true },
        _count: { _all: true },
      }),
    ]);
    const active = subscriptions.filter((s) => s.status === PositioningSubscriptionStatus.ACTIVE);
    const mrr = new Map<string, number>();
    for (const sub of active) {
      mrr.set(sub.currency, roundMoney((mrr.get(sub.currency) ?? 0) + sub.priceMonthly));
    }
    return {
      plans: plans.map((plan) => ({
        ...plan,
        activeCount: active.filter((s) => s.planId === plan.id).length,
      })),
      subscriptions: subscriptions.map((s) => ({
        id: s.id,
        companyId: s.company.id,
        companyName: s.company.name,
        city: s.company.city,
        planName: s.plan.name,
        tier: s.plan.tier,
        status: s.status,
        priceMonthly: s.priceMonthly,
        currency: s.currency,
        startedAt: s.startedAt,
        cancelledAt: s.cancelledAt,
      })),
      mrr: [...mrr.entries()].map(([currency, amount]) => ({ currency, amount })),
      billed: charges.map((c) => ({
        currency: c.currency,
        amount: roundMoney(c._sum.amount ?? 0),
        charges: c._count._all,
      })),
    };
  }

  /** ATAR edita un plan. El precio nuevo vale para las contrataciones nuevas. */
  async updatePlan(user: AuthUser, planId: string, dto: UpdatePositioningPlanDto) {
    this.assertAdmin(user);
    const plan = await this.prisma.positioningPlan.findUnique({ where: { id: planId } });
    if (!plan) throw new NotFoundException('Plan no encontrado.');
    const data: Prisma.PositioningPlanUpdateInput = {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.tagline !== undefined ? { tagline: dto.tagline.trim() } : {}),
      ...(dto.priceMonthly !== undefined ? { priceMonthly: dto.priceMonthly } : {}),
      ...(dto.currency !== undefined ? { currency: dto.currency } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      ...(dto.features !== undefined
        ? { features: dto.features.map((f) => f.trim()).filter(Boolean) }
        : {}),
    };
    const updated = await this.prisma.positioningPlan.update({ where: { id: planId }, data });
    await this.prisma.billingAuditLog.create({
      data: {
        actorUserId: user.userId,
        action: 'POSITIONING_PLAN_UPDATED',
        entity: 'PositioningPlan',
        entityId: planId,
        previousValue: {
          name: plan.name,
          priceMonthly: plan.priceMonthly,
          currency: plan.currency,
          isActive: plan.isActive,
        } as Prisma.InputJsonValue,
        newValue: {
          name: updated.name,
          priceMonthly: updated.priceMonthly,
          currency: updated.currency,
          isActive: updated.isActive,
        } as Prisma.InputJsonValue,
      },
    });
    return updated;
  }

  private async companyName(companyId: string) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { name: true },
    });
    return company?.name ?? 'Una empresa';
  }

  private async notifyAdmins(companyId: string, title: string, detail: string) {
    const admins = await this.prisma.membership.findMany({
      where: { role: MembershipRole.ADMIN },
      select: { userId: true },
    });
    const userIds = [...new Set(admins.map((a) => a.userId))];
    if (userIds.length === 0) return;
    await this.notifications
      .createForUsers({
        userIds,
        companyId,
        type: NotificationType.POSITIONING_UPDATED,
        title,
        detail,
        href: '/dashboard/admin/monetizacion',
        metadata: {},
      })
      .catch(() => undefined);
  }
}
