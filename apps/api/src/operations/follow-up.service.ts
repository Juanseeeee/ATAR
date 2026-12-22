import {
  ForbiddenException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeliveryStatus,
  MembershipRole,
  NotificationType,
  OpportunityStatus,
  OrderFulfillmentStatus,
  Prisma,
  RequestStatus,
} from '@prisma/client';
import { AuthUser } from '../auth/auth-user.interface';
import { BillingSettlementsService } from '../billing/billing-settlements.service';
import { isPlatformAdmin } from '../common/workspace.util';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { OperationsService } from './operations.service';
import { buildOrderLines, computeTracking } from './order-tracking';
import { deliveryTraceCode, orderTraceCode } from './trace';

const DAY = 24 * 60 * 60 * 1000;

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

function formatDate(date: Date) {
  return new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'long',
  }).format(date);
}

/**
 * Seguimiento comercial automatico (lo que haria un administrativo): recuerda
 * cotizar, confirmar la OC, entregar a tiempo, confirmar la recepcion y
 * registrar la factura, y avisa a ATAR de las operaciones trabadas. Cada aviso
 * sale una sola vez (FollowUpLog). Corre solo cada N horas en produccion
 * (OPERATIONS_FOLLOW_UP_HOURS) y a mano desde el tablero de ATAR.
 */
@Injectable()
export class FollowUpService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FollowUpService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly operations: OperationsService,
    private readonly settlements: BillingSettlementsService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    const configured = this.config.get<string>('OPERATIONS_FOLLOW_UP_HOURS');
    const production = this.config.get<string>('APP_ENV') === 'production';
    const hours = Number(configured ?? (production ? 6 : 0));
    if (
      !Number.isFinite(hours) ||
      hours <= 0 ||
      process.env.NODE_ENV === 'test'
    )
      return;
    this.timer = setInterval(
      () => void this.runSafely(),
      hours * 60 * 60 * 1000,
    );
    this.timer.unref();
    setTimeout(() => void this.runSafely(), 2 * 60 * 1000).unref();
    this.logger.log(`Seguimiento automático cada ${hours} h.`);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async runSafely() {
    try {
      const result = await this.run();
      if (result.sent > 0)
        this.logger.log(`Seguimiento: ${result.sent} avisos.`);
    } catch (error) {
      this.logger.error(
        `Seguimiento automático: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async runManually(user: AuthUser) {
    if (!isPlatformAdmin(user))
      throw new ForbiddenException('Solo para administradores de ATAR.');
    return this.run(user);
  }

  /** Registra el aviso antes de mandarlo: si ya estaba, no se repite. */
  private async once(key: string, send: () => Promise<unknown>) {
    try {
      await this.prisma.followUpLog.create({ data: { key } });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        return false;
      throw error;
    }
    await send();
    return true;
  }

  async run(user?: AuthUser) {
    if (this.running)
      return { sent: 0, details: ['Ya hay un seguimiento en curso.'] };
    this.running = true;
    const details: string[] = [];
    let sent = 0;
    const track = async (
      key: string,
      label: string,
      send: () => Promise<unknown>,
    ) => {
      if (await this.once(key, send)) {
        sent += 1;
        details.push(label);
      }
    };
    try {
      const now = new Date();

      // 1. Solicitudes sin cotizar hace mas de 2 dias.
      const assignments = await this.prisma.requestAssignment.findMany({
        where: {
          status: {
            in: [
              OpportunityStatus.NEW,
              OpportunityStatus.UNASSIGNED,
              OpportunityStatus.ASSIGNED,
              OpportunityStatus.IN_RESPONSE,
            ],
          },
          createdAt: { lt: new Date(now.getTime() - 2 * DAY) },
          request: {
            status: { in: [RequestStatus.PUBLISHED, RequestStatus.REVIEWING] },
            OR: [{ dueDate: null }, { dueDate: { gt: now } }],
          },
        },
        select: {
          id: true,
          supplierCompanyId: true,
          sellerUserId: true,
          request: {
            select: {
              id: true,
              title: true,
              buyerCompany: { select: { name: true } },
            },
          },
        },
        take: 300,
      });
      for (const assignment of assignments) {
        await track(
          `quote-reminder:${assignment.id}`,
          `Recordatorio de cotización: ${assignment.request.title}`,
          () =>
            this.notifications.createForCompany({
              companyId: assignment.supplierCompanyId,
              roles: [MembershipRole.SUPPLIER, MembershipRole.SELLER],
              ...(assignment.sellerUserId
                ? { userIds: [assignment.sellerUserId] }
                : {}),
              type: NotificationType.REQUEST_RECEIVED,
              title: 'Tenés una solicitud sin cotizar',
              detail: `${assignment.request.buyerCompany.name} espera tu cotización de ${assignment.request.title}.`,
              href: `/dashboard/proveedor/solicitudes/${assignment.request.id}`,
              metadata: { requestId: assignment.request.id, followUp: 'quote' },
            }),
        );
      }

      // 2..7. Ordenes de compra activas.
      const requests = await this.prisma.request.findMany({
        where: {
          status: RequestStatus.ORDER_ISSUED,
          order: { isNot: null },
          awardedQuoteId: { not: null },
        },
        include,
        take: 500,
      });
      for (const request of requests) {
        const quote = request.awardedQuote!;
        const order = request.order!;
        const supplierId = quote.supplierCompanyId;
        const code = orderTraceCode(request.traceCode) ?? order.orderNumber;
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
          now,
        });
        const supplierHref = `/dashboard/proveedor/pedidos/${request.id}`;
        const buyerHref = `/dashboard/comprador/solicitudes/${request.id}#entregas`;

        // OC sin confirmar.
        if (
          order.fulfillmentStatus === OrderFulfillmentStatus.ISSUED &&
          now.getTime() - order.issuedAt.getTime() > 2 * DAY
        ) {
          await track(
            `oc-approval:${order.id}`,
            `OC sin confirmar: ${code}`,
            () =>
              this.notifications.createForCompany({
                companyId: supplierId,
                roles: [MembershipRole.SUPPLIER],
                type: NotificationType.ORDER_ISSUED,
                title: `La orden ${code} espera tu confirmación`,
                detail: `${request.buyerCompany.name} emitió la orden de compra de ${request.title} hace más de 2 días.`,
                href: supplierHref,
                metadata: { requestId: request.id, followUp: 'order-approval' },
              }),
          );
        }

        // Entrega prometida en los proximos 3 dias.
        if (
          order.promisedDate &&
          summary.state !== 'COMPLETED' &&
          order.promisedDate.getTime() > now.getTime() &&
          order.promisedDate.getTime() - now.getTime() < 3 * DAY
        ) {
          await track(`due-soon:${order.id}`, `Entrega próxima: ${code}`, () =>
            this.notifications.createForCompany({
              companyId: supplierId,
              roles: [MembershipRole.SUPPLIER],
              type: NotificationType.ORDER_UPDATED,
              title: `La entrega de ${code} vence el ${formatDate(order.promisedDate!)}`,
              detail: `¿Llegás con ${request.title} para ${request.buyerCompany.name}? Si va a haber demora, avisale por el chat.`,
              href: supplierHref,
              metadata: { requestId: request.id, followUp: 'due-soon' },
            }),
          );
        }

        // Entregas sin confirmar: recordatorio al comprador (3 dias) y revision de ATAR (10).
        for (const delivery of order.deliveries) {
          if (delivery.status !== DeliveryStatus.IN_TRANSIT) continue;
          const age = now.getTime() - delivery.dispatchedAt.getTime();
          const dCode = deliveryTraceCode(request.traceCode, delivery.sequence);
          if (age > 3 * DAY) {
            await track(
              `receipt-reminder:${delivery.id}`,
              `Recepción sin confirmar: ${dCode}`,
              () =>
                this.notifications.createForCompany({
                  companyId: request.buyerCompanyId,
                  roles: [MembershipRole.BUYER],
                  type: NotificationType.FULFILLMENT_UPDATED,
                  title: `¿Llegó la entrega ${dCode}?`,
                  detail: `${quote.supplierCompany.name} la despachó el ${formatDate(delivery.dispatchedAt)}. Confirmá lo que recibiste (o reenviá el enlace a tu depósito).`,
                  href: buyerHref,
                  metadata: {
                    requestId: request.id,
                    deliveryId: delivery.id,
                    fulfillmentStatus: 'DELIVERED',
                    followUp: 'receipt',
                  },
                }),
            );
          }
          if (age > 10 * DAY) {
            await track(
              `receipt-review:${delivery.id}`,
              `Revisión documental: ${dCode}`,
              () =>
                this.operations.notifyAdmins({
                  title: `Revisión documental: ${dCode}`,
                  detail: `${request.buyerCompany.name} no confirmó en 10 días la entrega de ${quote.supplierCompany.name}. El silencio no cuenta como recepción: pedir remito firmado.`,
                  requestId: request.id,
                }),
            );
          }
        }

        // Remito sin factura.
        const missingInvoice = summary.alerts.find(
          (alert) => alert.code === 'MISSING_INVOICE',
        );
        if (missingInvoice) {
          const received = order.deliveries.filter(
            (delivery) => delivery.status !== DeliveryStatus.IN_TRANSIT,
          ).length;
          await track(
            `missing-invoice:${order.id}:${received}`,
            `Falta factura: ${code}`,
            () =>
              this.notifications.createForCompany({
                companyId: supplierId,
                roles: [MembershipRole.SUPPLIER],
                type: NotificationType.ORDER_UPDATED,
                title: `Registrá la factura de ${code}`,
                detail: missingInvoice.message,
                href: supplierHref,
                metadata: { requestId: request.id, followUp: 'invoice' },
              }),
          );
        }

        // Saldo pendiente sin movimiento hace una semana.
        const last = order.deliveries[order.deliveries.length - 1];
        if (
          summary.state === 'PARTIAL' &&
          last &&
          last.status !== DeliveryStatus.IN_TRANSIT &&
          now.getTime() - (last.receivedAt ?? last.dispatchedAt).getTime() >
            7 * DAY
        ) {
          const balance = summary.lines
            .filter((line) => line.pending > 0)
            .map(
              (line) =>
                `${line.pending.toLocaleString('es-AR')}${line.unit ? ` ${line.unit}` : ''} de ${line.product}`,
            )
            .join(', ');
          await track(
            `balance:${order.id}:${last.sequence}`,
            `Saldo pendiente: ${code}`,
            () =>
              this.notifications.createForCompany({
                companyId: supplierId,
                roles: [MembershipRole.SUPPLIER],
                type: NotificationType.ORDER_UPDATED,
                title: `Saldo pendiente de ${code}`,
                detail: `Falta entregar ${balance} a ${request.buyerCompany.name}. ¿Cuándo sale la próxima entrega?`,
                href: supplierHref,
                metadata: { requestId: request.id, followUp: 'balance' },
              }),
          );
        }

        // OC vencida.
        if (summary.delayed) {
          await track(
            `overdue:${order.id}`,
            `OC vencida: ${code}`,
            async () => {
              await this.notifications.createForCompany({
                companyId: supplierId,
                roles: [MembershipRole.SUPPLIER],
                type: NotificationType.ORDER_UPDATED,
                title: `La orden ${code} está vencida`,
                detail: `La fecha prometida (${formatDate(order.promisedDate!)}) ya pasó y quedan saldos de ${request.title}. Avisale al cliente cuándo llega.`,
                href: supplierHref,
                metadata: { requestId: request.id, followUp: 'overdue' },
              });
              await this.operations.notifyAdmins({
                title: `OC vencida: ${code}`,
                detail: `${request.buyerCompany.name} ← ${quote.supplierCompany.name}: ${summary.percent}% cumplido y la fecha prometida ya pasó.`,
                requestId: request.id,
              });
            },
          );
        }
      }

      // Liquidaciones de ATAR por vencer o vencidas (recordatorios de pago).
      const system: AuthUser = user ?? {
        userId: 'system',
        email: 'system@atar',
        memberships: [{ role: MembershipRole.ADMIN, companyId: 'system' }],
      };
      await this.settlements
        .runDueReminders(system)
        .then(() => details.push('Recordatorios de liquidaciones revisados.'))
        .catch((error: unknown) =>
          this.logger.warn(`Recordatorios de liquidaciones: ${String(error)}`),
        );

      return { sent, details };
    } finally {
      this.running = false;
    }
  }
}
