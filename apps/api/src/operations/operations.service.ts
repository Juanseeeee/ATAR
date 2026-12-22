import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CommissionStatus,
  DeliveryStatus,
  MembershipRole,
  NotificationType,
  OperationDocumentKind,
  OrderFulfillmentStatus,
  Prisma,
  RequestEventType,
  RequestStatus,
} from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import QRCode from 'qrcode';
import { AuthUser } from '../auth/auth-user.interface';
import { BillingService } from '../billing/billing.service';
import {
  isPlatformAdmin,
  listWorkspaceCompanyIds,
} from '../common/workspace.util';
import { buildDocumentPdf } from '../documents/document-pdf';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CloseOrderDto,
  ConfirmReceiptDto,
  CreateDeliveryDto,
  OperationFileDto,
  ReadInvoiceDto,
  RegisterInvoiceDto,
} from './dto/operations.dto';
import { InvoiceReaderAi } from './invoice-reader.ai';
import {
  buildOrderLines,
  computeTracking,
  deliveryValue,
  formatQty,
  OrderLine,
  TRACKING_STATE_LABEL,
} from './order-tracking';
import {
  deliveryTraceCode,
  invoiceLegend,
  orderTraceCode,
  quoteTraceCode,
} from './trace';
import { TraceService } from './trace.service';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const documentSelect = {
  id: true,
  kind: true,
  fileName: true,
  mimeType: true,
  size: true,
  deliveryId: true,
  uploadedVia: true,
  createdAt: true,
} satisfies Prisma.OperationDocumentSelect;

const operationInclude = {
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
      deliveries: {
        include: { items: true, documents: { select: documentSelect } },
        orderBy: { sequence: 'asc' },
      },
      invoices: {
        include: { items: true, document: { select: documentSelect } },
        orderBy: { createdAt: 'asc' },
      },
    },
  },
} satisfies Prisma.RequestInclude;

type Operation = Prisma.RequestGetPayload<{ include: typeof operationInclude }>;
type Delivery = NonNullable<Operation['order']>['deliveries'][number];

type Capabilities = { buyer: boolean; supplier: boolean; admin: boolean };

type ReceiptActor =
  { channel: 'PLATFORM'; user: AuthUser } | { channel: 'LINK' };

const DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  IN_TRANSIT: 'En camino',
  RECEIVED: 'Recibida conforme',
  RECEIVED_WITH_DIFFERENCES: 'Recibida con diferencias',
  REJECTED: 'Rechazada',
};

function decodeFile(file: OperationFileDto) {
  const buffer = Buffer.from(file.data.replace(/^data:[^,]+,/, ''), 'base64');
  if (buffer.length === 0)
    throw new BadRequestException('El archivo llegó vacío.');
  if (buffer.length > MAX_FILE_BYTES)
    throw new BadRequestException('El archivo supera los 5 MB.');
  return buffer;
}

/**
 * Cumplimiento de la orden de compra: entregas parciales, recepcion del
 * comprador (en la plataforma o con el QR del remito), facturas y la
 * comision de ATAR por cada entrega recibida.
 */
@Injectable()
export class OperationsService {
  private readonly logger = new Logger(OperationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly trace: TraceService,
    private readonly billing: BillingService,
    private readonly notifications: NotificationsService,
    private readonly reader: InvoiceReaderAi,
    private readonly config: ConfigService,
  ) {}

  /** Enlace publico de recepcion (el que abre el QR). */
  receiptUrl(token: string) {
    const base = (
      this.config.get<string>('APP_WEB_URL') ?? 'http://localhost:3000'
    ).replace(/\/+$/, '');
    return `${base}/recepcion/${token}`;
  }

  // ------------------------------------------------------------------ lectura

  private async load(requestId: string) {
    const request = await this.prisma.request.findUnique({
      where: { id: requestId },
      include: operationInclude,
    });
    if (!request) throw new NotFoundException('Operación no encontrada.');
    if (!request.traceCode) {
      request.traceCode = await this.trace.ensureQuietly(requestId);
    }
    return request;
  }

  private capabilities(
    user: AuthUser,
    request: Operation,
    activeCompanyId?: string,
  ): Capabilities {
    const supplierId = request.awardedQuote?.supplierCompanyId;
    const buyerIds = listWorkspaceCompanyIds(user, 'buyer');
    const supplierIds = listWorkspaceCompanyIds(user, 'supplier');
    let buyer = buyerIds.includes(request.buyerCompanyId);
    let supplier = !!supplierId && supplierIds.includes(supplierId);
    // Una empresa que compra y vende: la empresa activa decide el lado.
    if (buyer && supplier && activeCompanyId) {
      buyer = activeCompanyId === request.buyerCompanyId;
      supplier = activeCompanyId === supplierId;
    }
    const caps = { buyer, supplier, admin: isPlatformAdmin(user) };
    if (!caps.buyer && !caps.supplier && !caps.admin) {
      throw new ForbiddenException('No tenés acceso a esta operación.');
    }
    return caps;
  }

  private requireOrder(request: Operation) {
    if (!request.awardedQuote || !request.order) {
      throw new BadRequestException(
        'Esta operación todavía no tiene orden de compra.',
      );
    }
    return { quote: request.awardedQuote, order: request.order };
  }

  private lines(request: Operation): OrderLine[] {
    return request.awardedQuote
      ? buildOrderLines(request, request.awardedQuote)
      : [];
  }

  private summary(request: Operation) {
    const { quote, order } = this.requireOrder(request);
    return computeTracking({
      lines: this.lines(request),
      deliveries: order.deliveries,
      invoices: order.invoices,
      fulfillmentStatus: order.fulfillmentStatus,
      requestStatus: request.status,
      promisedDate: order.promisedDate,
      currency: quote.currency,
      supplierTaxId: quote.supplierCompany.taxId,
      buyerTaxId: request.buyerCompany.taxId,
    });
  }

  async tracking(user: AuthUser, requestId: string, activeCompanyId?: string) {
    const request = await this.load(requestId);
    const caps = this.capabilities(user, request, activeCompanyId);
    return this.view(request, caps);
  }

  private async view(request: Operation, caps: Capabilities) {
    const { quote, order } = this.requireOrder(request);
    const summary = this.summary(request);
    const code = request.traceCode;
    const seesNet = caps.supplier || caps.admin;

    let commission: Record<string, number | string | null> | undefined;
    if (caps.admin) {
      const rows = await this.prisma.billingCommission.findMany({
        where: {
          requestId: request.id,
          status: { not: CommissionStatus.VOID },
        },
        select: { commissionAmount: true },
      });
      const generated = rows.reduce(
        (sum, row) => sum + row.commissionAmount,
        0,
      );
      const rate = quote.platformFeePercent ?? null;
      const potential =
        rate !== null && summary.orderedNetValue !== null
          ? (summary.orderedNetValue * rate) / 100
          : null;
      commission = {
        ratePercent: rate,
        potential,
        generated,
        pending: potential !== null ? Math.max(0, potential - generated) : null,
        currency: quote.currency,
      };
    }
    let bonus: { amount: number; currency: string } | undefined;
    if (caps.buyer || caps.admin) {
      const credits = await this.prisma.buyerCredit.findMany({
        where: { requestId: request.id, status: 'ACCRUED' },
        select: { amount: true },
      });
      const amount = credits.reduce((sum, credit) => sum + credit.amount, 0);
      if (amount > 0) bonus = { amount, currency: quote.currency };
    }

    return {
      requestId: request.id,
      title: request.title,
      traceCode: code,
      quoteCode: quoteTraceCode(code, quote.traceSeq),
      orderCode: orderTraceCode(code),
      orderNumber: order.orderNumber,
      buyerOrderNumber: order.buyerOrderNumber,
      legend: invoiceLegend(code, order.buyerOrderNumber),
      requestStatus: request.status,
      fulfillmentStatus: order.fulfillmentStatus,
      promisedDate: order.promisedDate,
      currency: quote.currency,
      buyer: { id: request.buyerCompany.id, name: request.buyerCompany.name },
      supplier: {
        id: quote.supplierCompany.id,
        name: quote.supplierCompany.name,
      },
      viewer: caps,
      state: summary.state,
      stateLabel: summary.delayed
        ? `${TRACKING_STATE_LABEL[summary.state]} · demorada`
        : TRACKING_STATE_LABEL[summary.state],
      delayed: summary.delayed,
      percent: summary.percent,
      orderedValue: summary.orderedValue,
      receivedValue: summary.receivedValue,
      invoicedNet: summary.invoicedNet,
      lines: summary.lines.map((line) => ({
        key: line.key,
        product: line.product,
        unit: line.unit,
        ordered: line.ordered,
        dispatched: line.dispatched,
        inTransit: line.inTransit,
        received: line.received,
        rejected: line.rejected,
        missing: line.missing,
        invoiced: line.invoiced,
        pending: line.pending,
        toDispatch: line.toDispatch,
        unitPrice: line.unitPrice,
        netUnitPrice: seesNet ? line.netUnitPrice : undefined,
      })),
      deliveries: order.deliveries.map((delivery) => ({
        id: delivery.id,
        code: deliveryTraceCode(code, delivery.sequence),
        sequence: delivery.sequence,
        status: delivery.status,
        statusLabel: DELIVERY_STATUS_LABEL[delivery.status],
        remitoNumber: delivery.remitoNumber,
        notes: delivery.notes,
        dispatchedAt: delivery.dispatchedAt,
        receivedAt: delivery.receivedAt,
        receivedByName: delivery.receivedByName,
        receivedByDni: delivery.receivedByDni,
        receiptChannel: delivery.receiptChannel,
        receiptNotes: delivery.receiptNotes,
        receiptToken: delivery.receiptToken,
        items: delivery.items.map((item) => ({
          lineKey: item.lineKey,
          product: item.productName,
          unit: item.unit,
          dispatched: item.quantityDispatched,
          received: item.quantityReceived,
          rejected: item.quantityRejected,
        })),
        documents: delivery.documents,
      })),
      invoices: order.invoices.map((invoice) => ({
        id: invoice.id,
        kind: invoice.kind,
        number: invoice.number,
        issueDate: invoice.issueDate,
        cae: invoice.cae,
        currency: invoice.currency,
        netAmount: invoice.netAmount,
        taxAmount: invoice.taxAmount,
        totalAmount: invoice.totalAmount,
        referencesOrder: invoice.referencesOrder,
        document: invoice.document,
        items: invoice.items.map((item) => ({
          lineKey: item.lineKey,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
        createdAt: invoice.createdAt,
      })),
      alerts: summary.alerts.filter((alert) => !alert.adminOnly || caps.admin),
      commission,
      bonus,
    };
  }

  // ----------------------------------------------------------------- despacho

  async createDelivery(
    user: AuthUser,
    requestId: string,
    dto: CreateDeliveryDto,
    activeCompanyId?: string,
  ) {
    const request = await this.load(requestId);
    const caps = this.capabilities(user, request, activeCompanyId);
    if (!caps.supplier)
      throw new ForbiddenException(
        'Solo el proveedor de la orden informa los despachos.',
      );
    const delivery = await this.dispatch(request, {
      items: dto.items,
      remitoNumber: dto.remitoNumber,
      notes: dto.notes,
      remito: dto.remito,
      userId: user.userId,
    });
    return {
      deliveryId: delivery.id,
      tracking: await this.view(await this.load(requestId), caps),
    };
  }

  private async dispatch(
    request: Operation,
    params: {
      items: Array<{ lineKey: string; quantity: number }>;
      remitoNumber?: string;
      notes?: string;
      remito?: OperationFileDto;
      userId: string;
      notify?: boolean;
    },
  ) {
    const { order } = this.requireOrder(request);
    if (request.status !== RequestStatus.ORDER_ISSUED) {
      throw new BadRequestException('La orden de compra no está activa.');
    }
    if (order.fulfillmentStatus === OrderFulfillmentStatus.ISSUED) {
      throw new BadRequestException('Primero confirmá la orden de compra.');
    }
    const summary = this.summary(request);
    const byKey = new Map(summary.lines.map((line) => [line.key, line]));
    const items = params.items.filter((item) => item.quantity > 0);
    if (items.length === 0)
      throw new BadRequestException(
        'Indicá cuánto despachás de al menos un producto.',
      );
    for (const item of items) {
      const line = byKey.get(item.lineKey);
      if (!line)
        throw new BadRequestException(
          'Uno de los productos no es de esta orden.',
        );
      // Hasta 10% de tolerancia sobre el saldo (rollos, metros, kilos).
      if (
        line.toDispatch !== null &&
        item.quantity > line.toDispatch * 1.1 + 0.0001
      ) {
        throw new BadRequestException(
          `De ${line.product} quedan ${formatQty(line.toDispatch)}${line.unit ? ` ${line.unit}` : ''} por despachar.`,
        );
      }
    }
    const remito = params.remito ? decodeFile(params.remito) : null;

    const delivery = await this.prisma.$transaction(async (tx) => {
      const last = await tx.orderDelivery.aggregate({
        where: { orderId: order.id },
        _max: { sequence: true },
      });
      const sequence = (last._max.sequence ?? 0) + 1;
      const created = await tx.orderDelivery.create({
        data: {
          orderId: order.id,
          requestId: request.id,
          sequence,
          remitoNumber: params.remitoNumber?.trim() || null,
          notes: params.notes?.trim() || null,
          dispatchedByUserId: params.userId,
          receiptToken: randomBytes(18).toString('base64url'),
          items: {
            create: items.map((item) => {
              const line = byKey.get(item.lineKey)!;
              return {
                lineKey: item.lineKey,
                productName: line.product,
                unit: line.unit,
                quantityDispatched: item.quantity,
              };
            }),
          },
        },
      });
      if (remito && params.remito) {
        await tx.operationDocument.create({
          data: {
            requestId: request.id,
            deliveryId: created.id,
            kind: OperationDocumentKind.REMITO,
            fileName: params.remito.name,
            mimeType: params.remito.mimeType,
            size: remito.length,
            data: remito,
            uploadedByUserId: params.userId,
            uploadedVia: 'PLATFORM',
          },
        });
      }
      if (order.fulfillmentStatus !== OrderFulfillmentStatus.DISPATCHED) {
        await tx.purchaseOrder.update({
          where: { id: order.id },
          data: { fulfillmentStatus: OrderFulfillmentStatus.DISPATCHED },
        });
      }
      const code = deliveryTraceCode(request.traceCode, sequence);
      await tx.requestEvent.create({
        data: {
          requestId: request.id,
          type: RequestEventType.ORDER_DISPATCHED,
          title: `Despacho ${code}`,
          detail: `${request.awardedQuote!.supplierCompany.name} despachó ${this.describe(items, byKey)}${
            params.remitoNumber ? ` (remito ${params.remitoNumber})` : ''
          }.`,
          actorRole: MembershipRole.SUPPLIER,
          actorCompanyName: request.awardedQuote!.supplierCompany.name,
        },
      });
      return { ...created, code };
    });

    if (params.notify === false) return delivery;
    await this.notifications
      .createForCompany({
        companyId: request.buyerCompanyId,
        roles: [MembershipRole.BUYER],
        type: NotificationType.FULFILLMENT_UPDATED,
        title: `Entrega en camino: ${delivery.code}`,
        detail: `${request.awardedQuote!.supplierCompany.name} despachó ${this.describe(items, byKey)} de ${request.title}. Cuando llegue, confirmá lo que recibiste.`,
        href: `/dashboard/comprador/solicitudes/${request.id}#entregas`,
        metadata: {
          requestId: request.id,
          deliveryId: delivery.id,
          fulfillmentStatus: 'DISPATCHED',
        },
      })
      .catch((error: unknown) =>
        this.logger.warn(`Aviso de despacho: ${String(error)}`),
      );
    return delivery;
  }

  private describe(
    items: Array<{ lineKey: string; quantity: number }>,
    byKey: Map<string, { product: string; unit: string | null }>,
  ) {
    return items
      .map((item) => {
        const line = byKey.get(item.lineKey);
        return `${formatQty(item.quantity)}${line?.unit ? ` ${line.unit}` : ''} de ${line?.product ?? 'producto'}`;
      })
      .join(', ');
  }

  /**
   * Flujo simple (boton "Marcar como despachado" o ATARIA): despacha todo el
   * saldo en una entrega, si no hay otra en camino.
   */
  async dispatchRemaining(
    requestId: string,
    userId: string,
    options: { notify?: boolean } = {},
  ) {
    const request = await this.load(requestId);
    if (
      !request.order ||
      request.order.deliveries.some(
        (delivery) => delivery.status === DeliveryStatus.IN_TRANSIT,
      )
    ) {
      return null;
    }
    const items = this.summary(request)
      .lines.filter((line) => (line.toDispatch ?? 0) > 0)
      .map((line) => ({ lineKey: line.key, quantity: line.toDispatch! }));
    if (items.length === 0) return null;
    return this.dispatch(request, { items, userId, notify: options.notify });
  }

  async attachRemito(
    user: AuthUser,
    deliveryId: string,
    file: OperationFileDto,
    activeCompanyId?: string,
  ) {
    const delivery = await this.prisma.orderDelivery.findUnique({
      where: { id: deliveryId },
    });
    if (!delivery) throw new NotFoundException('Entrega no encontrada.');
    const request = await this.load(delivery.requestId);
    const caps = this.capabilities(user, request, activeCompanyId);
    if (!caps.supplier)
      throw new ForbiddenException('Solo el proveedor adjunta el remito.');
    const buffer = decodeFile(file);
    await this.prisma.operationDocument.create({
      data: {
        requestId: request.id,
        deliveryId,
        kind: OperationDocumentKind.REMITO,
        fileName: file.name,
        mimeType: file.mimeType,
        size: buffer.length,
        data: buffer,
        uploadedByUserId: user.userId,
        uploadedVia: 'PLATFORM',
      },
    });
    return this.view(await this.load(request.id), caps);
  }

  // ---------------------------------------------------------------- recepcion

  async confirmDelivery(
    user: AuthUser,
    deliveryId: string,
    dto: ConfirmReceiptDto,
    activeCompanyId?: string,
  ) {
    const delivery = await this.prisma.orderDelivery.findUnique({
      where: { id: deliveryId },
    });
    if (!delivery) throw new NotFoundException('Entrega no encontrada.');
    const request = await this.load(delivery.requestId);
    const caps = this.capabilities(user, request, activeCompanyId);
    if (!caps.buyer)
      throw new ForbiddenException('Solo el comprador confirma la recepción.');
    await this.receive(request, deliveryId, dto, { channel: 'PLATFORM', user });
    return this.view(await this.load(request.id), caps);
  }

  /** Pantalla publica del QR / enlace: solo lo necesario para recibir. */
  async receiptByToken(token: string) {
    const delivery = await this.prisma.orderDelivery.findUnique({
      where: { receiptToken: token },
    });
    if (!delivery)
      throw new NotFoundException('El enlace de recepción no es válido.');
    const request = await this.load(delivery.requestId);
    const current = request.order!.deliveries.find(
      (item) => item.id === delivery.id,
    )!;
    return {
      code: deliveryTraceCode(request.traceCode, current.sequence),
      orderCode: orderTraceCode(request.traceCode),
      buyerOrderNumber: request.order!.buyerOrderNumber,
      title: request.title,
      buyerName: request.buyerCompany.name,
      supplierName: request.awardedQuote!.supplierCompany.name,
      remitoNumber: current.remitoNumber,
      dispatchedAt: current.dispatchedAt,
      status: current.status,
      statusLabel: DELIVERY_STATUS_LABEL[current.status],
      receivedAt: current.receivedAt,
      receivedByName: current.receivedByName,
      items: current.items.map((item) => ({
        lineKey: item.lineKey,
        product: item.productName,
        unit: item.unit,
        dispatched: item.quantityDispatched,
        received: item.quantityReceived,
        rejected: item.quantityRejected,
      })),
    };
  }

  async confirmByToken(token: string, dto: ConfirmReceiptDto) {
    const delivery = await this.prisma.orderDelivery.findUnique({
      where: { receiptToken: token },
    });
    if (!delivery)
      throw new NotFoundException('El enlace de recepción no es válido.');
    if (!dto.receiverName?.trim() || !dto.receiverDni) {
      throw new BadRequestException(
        'Completá tu nombre y DNI para registrar la recepción.',
      );
    }
    const request = await this.load(delivery.requestId);
    await this.receive(request, delivery.id, dto, { channel: 'LINK' });
    return this.receiptByToken(token);
  }

  private async receive(
    request: Operation,
    deliveryId: string,
    dto: ConfirmReceiptDto,
    actor: ReceiptActor,
  ) {
    const { quote, order } = this.requireOrder(request);
    const delivery = order.deliveries.find((item) => item.id === deliveryId);
    if (!delivery) throw new NotFoundException('Entrega no encontrada.');

    if (delivery.status !== DeliveryStatus.IN_TRANSIT) {
      // El comprador puede corregir una recepción mientras la comisión no se liquidó.
      if (actor.channel === 'LINK') {
        throw new ConflictException(
          'Esta entrega ya fue registrada. Si hay un error, avisale al comprador.',
        );
      }
      const billed = await this.prisma.billingCommission.findFirst({
        where: {
          deliveryKey: deliveryId,
          status: { in: [CommissionStatus.INVOICED, CommissionStatus.PAID] },
        },
        select: { id: true },
      });
      if (billed) {
        throw new ConflictException(
          'Esta entrega ya se liquidó; para corregirla escribinos a soporte.',
        );
      }
    }

    const quantities = this.receiptQuantities(delivery, dto);
    const allOk = quantities.every(
      (item) => item.received === item.dispatched && item.rejected === 0,
    );
    const nothing = quantities.every((item) => item.received === 0);
    const status = allOk
      ? DeliveryStatus.RECEIVED
      : nothing
        ? DeliveryStatus.REJECTED
        : DeliveryStatus.RECEIVED_WITH_DIFFERENCES;
    const evidence = dto.evidence ? decodeFile(dto.evidence) : null;
    const code = deliveryTraceCode(request.traceCode, delivery.sequence);
    const actorName =
      actor.channel === 'LINK'
        ? `${dto.receiverName!.trim()} (DNI ${dto.receiverDni})`
        : request.buyerCompany.name;

    await this.prisma.$transaction(async (tx) => {
      await tx.orderDelivery.update({
        where: { id: deliveryId },
        data: {
          status,
          receivedAt: new Date(),
          receivedByName: dto.receiverName?.trim() || null,
          receivedByDni: dto.receiverDni ?? null,
          receivedByUserId:
            actor.channel === 'PLATFORM' ? actor.user.userId : null,
          receiptChannel: actor.channel,
          receiptNotes: dto.notes?.trim() || null,
        },
      });
      for (const item of quantities) {
        await tx.orderDeliveryItem.update({
          where: { deliveryId_lineKey: { deliveryId, lineKey: item.lineKey } },
          data: {
            quantityReceived: item.received,
            quantityRejected: item.rejected,
          },
        });
      }
      if (evidence && dto.evidence) {
        await tx.operationDocument.create({
          data: {
            requestId: request.id,
            deliveryId,
            kind: OperationDocumentKind.RECEIPT_EVIDENCE,
            fileName: dto.evidence.name,
            mimeType: dto.evidence.mimeType,
            size: evidence.length,
            data: evidence,
            uploadedByUserId:
              actor.channel === 'PLATFORM' ? actor.user.userId : null,
            uploadedVia: actor.channel,
          },
        });
      }
      await tx.requestEvent.create({
        data: {
          requestId: request.id,
          type: RequestEventType.ORDER_DELIVERED,
          title: `Recepción ${code}: ${DELIVERY_STATUS_LABEL[status].toLowerCase()}`,
          detail: `${actorName} registró la recepción${dto.notes ? `: ${dto.notes.trim()}` : '.'}`,
          actorRole: MembershipRole.BUYER,
          actorCompanyName: request.buyerCompany.name,
        },
      });
    });

    // Comision de ATAR y bonificacion del comprador de esta entrega.
    const lines = this.lines(request);
    const accepted = quantities.map((item) => ({
      lineKey: item.lineKey,
      quantity: item.received,
    }));
    await this.billing
      .upsertDeliveryCommission({
        requestId: request.id,
        deliveryId,
        baseAmount: deliveryValue(lines, accepted, 'netUnitPrice'),
      })
      .catch((error: unknown) =>
        this.logger.error(
          `Comisión de la entrega ${deliveryId}: ${String(error)}`,
        ),
      );
    await this.billing
      .upsertBuyerCredit({
        requestId: request.id,
        deliveryId,
        buyerCompanyId: request.buyerCompanyId,
        baseAmount: deliveryValue(lines, accepted, 'unitPrice'),
        currency: quote.currency,
      })
      .catch((error: unknown) =>
        this.logger.error(
          `Bonificación de la entrega ${deliveryId}: ${String(error)}`,
        ),
      );

    const refreshed = await this.load(request.id);
    const summary = this.summary(refreshed);
    if (
      summary.state === 'COMPLETED' &&
      refreshed.status === RequestStatus.ORDER_ISSUED
    ) {
      await this.complete(
        refreshed,
        summary.receivedNetValue,
        'La mercadería se recibió completa.',
      );
    } else if (refreshed.status === RequestStatus.ORDER_ISSUED) {
      const inTransit = refreshed.order!.deliveries.some(
        (item) => item.status === DeliveryStatus.IN_TRANSIT,
      );
      await this.prisma.purchaseOrder.update({
        where: { id: order.id },
        data: {
          fulfillmentStatus: inTransit
            ? OrderFulfillmentStatus.DISPATCHED
            : OrderFulfillmentStatus.IN_PRODUCTION,
        },
      });
    }

    // Avisos.
    const detail = this.receiptDetail(quantities, status, actorName);
    const notices: Array<Promise<unknown>> = [
      this.notifications.createForCompany({
        companyId: quote.supplierCompanyId,
        roles: [MembershipRole.SUPPLIER],
        type: NotificationType.FULFILLMENT_UPDATED,
        title:
          status === DeliveryStatus.RECEIVED
            ? `Recepción conforme ${code}`
            : status === DeliveryStatus.REJECTED
              ? `Entrega rechazada ${code}`
              : `Recepción con diferencias ${code}`,
        detail: `${request.title}: ${detail}`,
        href: `/dashboard/proveedor/pedidos/${request.id}`,
        metadata: { requestId: request.id, deliveryId },
      }),
    ];
    if (actor.channel === 'LINK') {
      notices.push(
        this.notifications.createForCompany({
          companyId: request.buyerCompanyId,
          roles: [MembershipRole.BUYER],
          type: NotificationType.FULFILLMENT_UPDATED,
          title: `Tu depósito registró la entrega ${code}`,
          detail: `${request.title}: ${detail}`,
          href: `/dashboard/comprador/solicitudes/${request.id}#entregas`,
          metadata: { requestId: request.id, deliveryId },
        }),
      );
    }
    if (status !== DeliveryStatus.RECEIVED) {
      notices.push(
        this.notifyAdmins({
          title: `Incidencia en ${code}`,
          detail: `${request.buyerCompany.name} ← ${quote.supplierCompany.name}: ${detail}`,
          requestId: request.id,
        }),
      );
    }
    await Promise.allSettled(notices);
  }

  private receiptQuantities(delivery: Delivery, dto: ConfirmReceiptDto) {
    return delivery.items.map((item) => {
      if (dto.outcome === 'OK') {
        return {
          lineKey: item.lineKey,
          product: item.productName,
          unit: item.unit,
          dispatched: item.quantityDispatched,
          received: item.quantityDispatched,
          rejected: 0,
        };
      }
      if (dto.outcome === 'REJECTED') {
        return {
          lineKey: item.lineKey,
          product: item.productName,
          unit: item.unit,
          dispatched: item.quantityDispatched,
          received: 0,
          rejected: item.quantityDispatched,
        };
      }
      const input = dto.items?.find((entry) => entry.lineKey === item.lineKey);
      if (!input) {
        throw new BadRequestException(
          `Indicá cuánto recibiste de ${item.productName}.`,
        );
      }
      if (
        input.received + input.rejected >
        item.quantityDispatched * 1.1 + 0.0001
      ) {
        throw new BadRequestException(
          `De ${item.productName} se despacharon ${formatQty(item.quantityDispatched)}; revisá las cantidades.`,
        );
      }
      return {
        lineKey: item.lineKey,
        product: item.productName,
        unit: item.unit,
        dispatched: item.quantityDispatched,
        received: input.received,
        rejected: input.rejected,
      };
    });
  }

  private receiptDetail(
    quantities: Array<{
      product: string;
      unit: string | null;
      dispatched: number;
      received: number;
      rejected: number;
    }>,
    status: DeliveryStatus,
    actorName: string,
  ) {
    if (status === DeliveryStatus.RECEIVED)
      return `${actorName} recibió todo conforme.`;
    const parts = quantities.map((item) => {
      const unit = item.unit ? ` ${item.unit}` : '';
      const missing = item.dispatched - item.received - item.rejected;
      return [
        `${item.product}: ${formatQty(item.received)} de ${formatQty(item.dispatched)}${unit} conforme`,
        item.rejected > 0 ? `${formatQty(item.rejected)} rechazados` : null,
        missing > 0.0001 ? `${formatQty(missing)} faltantes` : null,
      ]
        .filter(Boolean)
        .join(', ');
    });
    return `${actorName} registró: ${parts.join('; ')}.`;
  }

  /**
   * Confirmar todo lo que esta en camino como recibido conforme (boton
   * "Confirmar recepcion" y ATARIA). Si el proveedor marco entregado sin
   * informar despachos, primero arma la entrega con el saldo.
   */
  async confirmAllInTransit(
    user: AuthUser,
    requestId: string,
    activeCompanyId?: string,
  ) {
    let request = await this.load(requestId);
    const caps = this.capabilities(user, request, activeCompanyId);
    if (!caps.buyer && !caps.admin)
      throw new ForbiddenException('Solo el comprador confirma la recepción.');
    const { order } = this.requireOrder(request);
    let inTransit = order.deliveries.filter(
      (delivery) => delivery.status === DeliveryStatus.IN_TRANSIT,
    );
    if (
      inTransit.length === 0 &&
      (order.fulfillmentStatus === OrderFulfillmentStatus.DISPATCHED ||
        order.fulfillmentStatus === OrderFulfillmentStatus.DELIVERED)
    ) {
      await this.dispatchRemaining(requestId, user.userId);
      request = await this.load(requestId);
      inTransit = request.order!.deliveries.filter(
        (delivery) => delivery.status === DeliveryStatus.IN_TRANSIT,
      );
    }
    if (inTransit.length === 0) {
      throw new BadRequestException(
        'No hay entregas en camino para confirmar.',
      );
    }
    for (const delivery of inTransit) {
      await this.receive(
        await this.load(requestId),
        delivery.id,
        { outcome: 'OK' },
        { channel: 'PLATFORM', user },
      );
    }
    const final = await this.load(requestId);
    return {
      completed: final.status === RequestStatus.COMPLETED,
      confirmed: inTransit.length,
    };
  }

  /** El comprador da por cumplida la orden aunque quede saldo. */
  async closeWithBalance(
    user: AuthUser,
    requestId: string,
    dto: CloseOrderDto,
    activeCompanyId?: string,
  ) {
    const request = await this.load(requestId);
    const caps = this.capabilities(user, request, activeCompanyId);
    if (!caps.buyer)
      throw new ForbiddenException('Solo el comprador puede cerrar la orden.');
    const { order } = this.requireOrder(request);
    if (request.status !== RequestStatus.ORDER_ISSUED)
      throw new BadRequestException('La orden ya está cerrada.');
    if (
      order.deliveries.some(
        (delivery) => delivery.status === DeliveryStatus.IN_TRANSIT,
      )
    ) {
      throw new BadRequestException(
        'Primero confirmá las entregas que están en camino.',
      );
    }
    const summary = this.summary(request);
    if (
      summary.receivedValue <= 0 &&
      !summary.lines.some((line) => line.received > 0)
    ) {
      throw new BadRequestException(
        'Todavía no recibiste nada de esta orden: si no va a llegar, cancelala.',
      );
    }
    await this.complete(
      request,
      summary.receivedNetValue,
      `Cerrada con saldo pendiente: ${dto.reason.trim()}`,
    );
    return this.view(await this.load(requestId), caps);
  }

  private async complete(
    request: Operation,
    receivedNetValue: number,
    reason: string,
  ) {
    const quote = request.awardedQuote!;
    await this.prisma.$transaction([
      this.prisma.purchaseOrder.update({
        where: { id: request.order!.id },
        data: { fulfillmentStatus: OrderFulfillmentStatus.DELIVERED },
      }),
      this.prisma.request.update({
        where: { id: request.id },
        data: { status: RequestStatus.COMPLETED },
      }),
      this.prisma.requestEvent.create({
        data: {
          requestId: request.id,
          type: RequestEventType.REQUEST_COMPLETED,
          title: 'Orden de compra cumplida',
          detail: reason,
          actorRole: MembershipRole.BUYER,
          actorCompanyName: request.buyerCompany.name,
        },
      }),
    ]);
    await this.billing
      .generateSellerCommission(request.id, receivedNetValue)
      .catch((error: unknown) =>
        this.logger.warn(
          `Comisión de vendedor de ${request.id}: ${String(error)}`,
        ),
      );
    await this.notifications
      .createForCompany({
        companyId: quote.supplierCompanyId,
        roles: [MembershipRole.SUPPLIER],
        type: NotificationType.REQUEST_COMPLETED,
        title: 'Operación completada',
        detail: `${request.title}: ${reason}`,
        href: `/dashboard/proveedor/pedidos/${request.id}`,
        metadata: { requestId: request.id, quoteId: quote.id },
      })
      .catch(() => undefined);
  }

  // ----------------------------------------------------------------- facturas

  async readInvoice(
    user: AuthUser,
    requestId: string,
    dto: ReadInvoiceDto,
    activeCompanyId?: string,
  ) {
    const request = await this.load(requestId);
    const caps = this.capabilities(user, request, activeCompanyId);
    if (!caps.supplier)
      throw new ForbiddenException('Solo el proveedor registra sus facturas.');
    const { quote, order } = this.requireOrder(request);
    const buffer = decodeFile(dto.file);
    const document = await this.prisma.operationDocument.create({
      data: {
        requestId,
        kind:
          dto.kind === 'CREDIT_NOTE'
            ? OperationDocumentKind.CREDIT_NOTE
            : OperationDocumentKind.INVOICE,
        fileName: dto.file.name,
        mimeType: dto.file.mimeType,
        size: buffer.length,
        data: buffer,
        uploadedByUserId: user.userId,
        uploadedVia: 'PLATFORM',
      },
      select: { id: true },
    });

    const lines = this.lines(request);
    const refs = lines.map((line, index) => ({ ref: `L${index + 1}`, line }));
    const references = [
      request.traceCode,
      orderTraceCode(request.traceCode),
      order.orderNumber,
      order.buyerOrderNumber,
    ].filter((value): value is string => !!value);
    let reading = null;
    let warning: string | null = null;
    try {
      reading = await this.reader.read({
        file: {
          data: buffer.toString('base64'),
          mimeType: dto.file.mimeType,
          name: dto.file.name,
        },
        references,
        lines: refs.map((entry) => ({
          ref: entry.ref,
          product: entry.line.product,
          unit: entry.line.unit,
        })),
      });
    } catch (error) {
      warning =
        'No pudimos leer el comprobante automáticamente: completá los datos a mano.';
      this.logger.warn(
        `Lectura de factura de ${requestId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (reading && !reading.readable) {
      warning =
        'El comprobante no se lee bien: revisá los datos o subí un PDF o una foto más nítida.';
    }
    const refToKey = new Map(refs.map((entry) => [entry.ref, entry.line.key]));
    const currency =
      reading?.currency === 'USD' || reading?.currency === 'ARS'
        ? reading.currency
        : quote.currency;
    return {
      documentId: document.id,
      warning,
      draft: {
        kind: reading?.kind === 'CREDIT_NOTE' ? 'CREDIT_NOTE' : dto.kind,
        number: reading?.number ?? '',
        issueDate: reading?.issue_date ?? null,
        cae: reading?.cae ?? null,
        supplierTaxId: reading?.supplier_tax_id ?? null,
        buyerTaxId: reading?.buyer_tax_id ?? null,
        currency,
        netAmount: reading?.net_amount ?? null,
        taxAmount: reading?.tax_amount ?? null,
        totalAmount: reading?.total_amount ?? null,
        referencesOrder: reading?.mentions_reference ?? false,
        items: (reading?.items ?? []).map((item) => ({
          lineKey: item.line_ref ? (refToKey.get(item.line_ref) ?? null) : null,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unit_price,
        })),
      },
    };
  }

  async registerInvoice(
    user: AuthUser,
    requestId: string,
    dto: RegisterInvoiceDto,
    activeCompanyId?: string,
  ) {
    const request = await this.load(requestId);
    const caps = this.capabilities(user, request, activeCompanyId);
    if (!caps.supplier)
      throw new ForbiddenException('Solo el proveedor registra sus facturas.');
    const { quote, order } = this.requireOrder(request);
    const keys = new Set(this.lines(request).map((line) => line.key));
    for (const item of dto.items ?? []) {
      if (item.lineKey && !keys.has(item.lineKey)) {
        throw new BadRequestException(
          'Uno de los renglones no es de esta orden.',
        );
      }
    }
    if (dto.documentId) {
      const document = await this.prisma.operationDocument.findUnique({
        where: { id: dto.documentId },
        select: { requestId: true },
      });
      if (document?.requestId !== requestId)
        throw new BadRequestException('El archivo no es de esta operación.');
    }
    const number = dto.number.trim().toUpperCase().replace(/\s+/g, ' ');
    try {
      await this.prisma.orderInvoice.create({
        data: {
          requestId,
          orderId: order.id,
          supplierCompanyId: quote.supplierCompanyId,
          kind: dto.kind,
          number,
          issueDate: dto.issueDate ? new Date(dto.issueDate) : null,
          cae: dto.cae?.trim() || null,
          supplierTaxId: dto.supplierTaxId?.trim() || null,
          buyerTaxId: dto.buyerTaxId?.trim() || null,
          currency: dto.currency,
          netAmount: dto.netAmount,
          taxAmount: dto.taxAmount ?? null,
          totalAmount: dto.totalAmount ?? null,
          referencesOrder: dto.referencesOrder ?? false,
          documentId: dto.documentId ?? null,
          createdByUserId: user.userId,
          items: {
            create: (dto.items ?? []).map((item) => ({
              lineKey: item.lineKey ?? null,
              description: item.description,
              quantity: item.quantity ?? null,
              unitPrice: item.unitPrice ?? null,
            })),
          },
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          `El comprobante ${number} ya está registrado.`,
        );
      }
      throw error;
    }
    await this.prisma.requestEvent.create({
      data: {
        requestId,
        type: RequestEventType.ORDER_UPDATED,
        title:
          dto.kind === 'CREDIT_NOTE'
            ? `Nota de crédito ${number}`
            : `Factura ${number}`,
        detail: `${quote.supplierCompany.name} registró ${dto.kind === 'CREDIT_NOTE' ? 'la nota de crédito' : 'la factura'} ${number}.`,
        actorRole: MembershipRole.SUPPLIER,
        actorCompanyName: quote.supplierCompany.name,
      },
    });
    if (dto.kind === 'CREDIT_NOTE') {
      await this.notifyAdmins({
        title: `Nota de crédito en ${request.traceCode ?? request.title}`,
        detail: `${quote.supplierCompany.name} registró la nota de crédito ${number}: revisar si corresponde ajustar la comisión.`,
        requestId,
      });
    }
    return this.view(await this.load(requestId), caps);
  }

  async deleteInvoice(
    user: AuthUser,
    invoiceId: string,
    activeCompanyId?: string,
  ) {
    const invoice = await this.prisma.orderInvoice.findUnique({
      where: { id: invoiceId },
    });
    if (!invoice) throw new NotFoundException('Comprobante no encontrado.');
    const request = await this.load(invoice.requestId);
    const caps = this.capabilities(user, request, activeCompanyId);
    if (!caps.supplier && !caps.admin)
      throw new ForbiddenException(
        'Solo el proveedor puede quitar su comprobante.',
      );
    await this.prisma.orderInvoice.delete({ where: { id: invoiceId } });
    return this.view(await this.load(request.id), caps);
  }

  // ----------------------------------------------------------------- archivos

  /** Constancia de despacho con el QR de recepcion, para mandar con el remito. */
  async deliveryPdf(
    user: AuthUser,
    deliveryId: string,
    activeCompanyId?: string,
  ) {
    const found = await this.prisma.orderDelivery.findUnique({
      where: { id: deliveryId },
      select: { requestId: true },
    });
    if (!found) throw new NotFoundException('Entrega no encontrada.');
    const request = await this.load(found.requestId);
    this.capabilities(user, request, activeCompanyId);
    const { quote, order } = this.requireOrder(request);
    const delivery = order.deliveries.find((item) => item.id === deliveryId)!;
    const companySelect = {
      name: true,
      legalName: true,
      taxId: true,
      taxCondition: true,
      address: true,
      city: true,
      province: true,
      logoUrl: true,
    } as const;
    const [supplier, buyer] = await Promise.all([
      this.prisma.company.findUnique({
        where: { id: quote.supplierCompanyId },
        select: companySelect,
      }),
      this.prisma.company.findUnique({
        where: { id: request.buyerCompanyId },
        select: companySelect,
      }),
    ]);
    const url = this.receiptUrl(delivery.receiptToken);
    const png = await QRCode.toBuffer(url, {
      type: 'png',
      margin: 1,
      width: 360,
      errorCorrectionLevel: 'M',
    });
    const code = deliveryTraceCode(request.traceCode, delivery.sequence);
    const buffer = await buildDocumentPdf({
      title: 'Constancia de despacho',
      number: code,
      date: delivery.dispatchedAt,
      meta: [
        [
          'Orden de compra',
          orderTraceCode(request.traceCode) ?? order.orderNumber,
        ],
        ['OC del cliente', order.buyerOrderNumber],
        ['Remito', delivery.remitoNumber],
      ],
      issuer: supplier ?? { name: quote.supplierCompany.name },
      counterpartLabel: 'Cliente',
      counterpart: buyer ?? { name: request.buyerCompany.name },
      infoBlocks: [
        {
          title: 'Entrega',
          rows: [
            ['Dirección', request.deliveryAddress],
            [
              'Localidad',
              [request.deliveryCity, request.deliveryProvince]
                .filter(Boolean)
                .join(', ') || null,
            ],
            ['Recibe', request.deliveryContactName],
            ['Horario', request.deliverySchedule],
          ],
        },
      ],
      lines: delivery.items.map((item) => ({
        product: item.productName,
        quantity: item.quantityDispatched,
        unit: item.unit,
      })),
      qr: {
        png,
        title: 'Confirmá la recepción escaneando este código',
        lines: [
          'Quien recibe la mercadería escanea el código con el celular (no hace falta usuario ni instalar nada).',
          'Indica si recibió conforme, con diferencias o si rechazó la entrega, y puede adjuntar una foto.',
          url,
        ],
      },
      notes: [
        {
          title: 'Referencia ATAR (incluir en factura y remito)',
          text: invoiceLegend(request.traceCode, order.buyerOrderNumber),
        },
        { title: 'Observaciones', text: delivery.notes },
      ],
      signatures: ['Entregó', 'Recibió (firma, aclaración y DNI)'],
      footerNote:
        'Constancia de despacho emitida a través de ATAR. Acompaña al remito del proveedor.',
    });
    return { fileName: `Despacho-${code}.pdf`, buffer };
  }

  async document(user: AuthUser, documentId: string, activeCompanyId?: string) {
    const document = await this.prisma.operationDocument.findUnique({
      where: { id: documentId },
    });
    if (!document) throw new NotFoundException('Archivo no encontrado.');
    const request = await this.load(document.requestId);
    this.capabilities(user, request, activeCompanyId);
    return {
      fileName: document.fileName,
      mimeType: document.mimeType,
      data: Buffer.from(document.data),
    };
  }

  // ------------------------------------------------------------------- avisos

  async notifyAdmins(params: {
    title: string;
    detail: string;
    requestId: string;
  }) {
    const admins = await this.prisma.membership.findMany({
      where: { role: MembershipRole.ADMIN },
      select: { userId: true, companyId: true },
    });
    if (admins.length === 0) return [];
    return this.notifications
      .createForUsers({
        companyId: admins[0].companyId,
        userIds: Array.from(new Set(admins.map((admin) => admin.userId))),
        type: NotificationType.ORDER_UPDATED,
        title: params.title,
        detail: params.detail,
        href: `/dashboard/admin/operaciones?operacion=${params.requestId}`,
        metadata: { requestId: params.requestId, admin: true },
      })
      .catch((error: unknown) => {
        this.logger.warn(`Aviso a administradores: ${String(error)}`);
        return [];
      });
  }
}
