import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  MembershipRole,
  QuoteItemAvailability,
  RequestStatus,
} from '@prisma/client';
import type { AuthUser } from '../auth/auth-user.interface';
import {
  isPlatformAdmin,
  resolveOptionalCompanyId,
} from '../common/workspace.util';
import { ConversationsService } from '../conversations/conversations.service';
import { invoiceLegend, quoteTraceCode } from '../operations/trace';
import { PrismaService } from '../prisma/prisma.service';
import { QuotesService } from '../quotes/quotes.service';
import { RequestsService } from '../requests/requests.service';
import {
  buildDocumentPdf,
  formatCalendarDate,
  type DocumentInfoBlock,
  type DocumentLine,
  type DocumentParty,
} from './document-pdf';

export type GeneratedDocument = { fileName: string; buffer: Buffer };

type RequestItemLike = {
  id: string;
  productName: string;
  quantity: number | null;
  unit: string | null;
  specifications: string | null;
};

type QuoteItemLike = {
  requestItemId: string;
  availability: QuoteItemAvailability;
  unitPrice: number | null;
  note: string | null;
};

const DELIVERY_MODE: Record<string, string> = {
  asap: 'Lo antes posible',
  exact: 'Fecha exacta',
  range: 'Rango de fechas',
};

function shortId(id: string) {
  return id.slice(-8).toUpperCase();
}

function fileSafe(value: string) {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function party(
  company: DocumentParty & Record<string, unknown>,
): DocumentParty {
  return {
    name: company.name,
    legalName: company.legalName,
    taxId: company.taxId,
    taxCondition: company.taxCondition,
    address: company.address,
    city: company.city,
    province: company.province,
    logoUrl: company.logoUrl,
  };
}

/**
 * Documentos PDF de una operacion. El acceso se valida con el mismo findOne
 * que usan las pantallas: si podes ver la solicitud o la cotizacion, podes
 * descargar su PDF.
 */
@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requests: RequestsService,
    private readonly quotes: QuotesService,
    private readonly conversations: ConversationsService,
  ) {}

  private readonly logger = new Logger(DocumentsService.name);

  /**
   * El comprador emite la orden de compra de la oferta que acepto: pasa la
   * solicitud a "orden emitida", le deja el PDF al proveedor en el chat de la
   * cotizacion y devuelve el mismo PDF para que el comprador lo descargue.
   * Si la orden ya estaba emitida, solo devuelve el PDF.
   */
  async issueOrder(
    user: AuthUser,
    requestId: string,
    activeCompanyId?: string,
  ): Promise<GeneratedDocument> {
    const current = await this.requests.findOne(
      user,
      requestId,
      activeCompanyId,
    );
    const alreadyIssued =
      current.status === RequestStatus.ORDER_ISSUED ||
      current.status === RequestStatus.COMPLETED;
    if (!alreadyIssued) {
      await this.requests.progress(
        user,
        requestId,
        'ISSUE_ORDER',
        activeCompanyId,
      );
    }
    const document = await this.orderDocument(user, requestId, activeCompanyId);

    if (!alreadyIssued && current.awardedQuoteId) {
      try {
        const conversation = await this.conversations.getOrCreateByQuote(
          user,
          current.awardedQuoteId,
        );
        await this.conversations.sendMessage(
          user,
          conversation.id,
          {
            body: 'Te emití la orden de compra. Confirmala desde Pedidos para empezar a preparar el pedido.',
            attachmentName: document.fileName,
            attachmentMimeType: 'application/pdf',
            attachmentSize: document.buffer.length,
            attachmentBase64: document.buffer.toString('base64'),
          },
          // El aviso de "recibiste la orden" ya lo manda progress().
          { notify: false },
        );
      } catch (error) {
        this.logger.warn(
          `No se pudo dejar la orden de compra de ${requestId} en el chat: ${(error as Error).message}`,
        );
      }
    }
    return document;
  }

  async requestDocument(
    user: AuthUser,
    id: string,
    activeCompanyId?: string,
  ): Promise<GeneratedDocument> {
    const request = await this.requests.findOne(user, id, activeCompanyId);

    // Para quien va: el proveedor que la mira, o el unico destinatario si es privada.
    let counterpart: DocumentParty | null = null;
    const viewerSupplierId = resolveOptionalCompanyId(
      user,
      MembershipRole.SUPPLIER,
      activeCompanyId,
    );
    const isBuyerView =
      request.buyerCompanyId ===
      resolveOptionalCompanyId(user, MembershipRole.BUYER, activeCompanyId);
    if (viewerSupplierId && !isBuyerView) {
      const company = await this.prisma.company.findUnique({
        where: { id: viewerSupplierId },
      });
      if (company) counterpart = party(company);
    } else if (request.privateRequest) {
      const targets = await this.prisma.requestTargetSupplier.findMany({
        where: { requestId: id },
        select: { supplierCompany: true },
        take: 2,
      });
      if (targets.length === 1) counterpart = party(targets[0].supplierCompany);
    }

    const lines = this.requestLines(request.items, request);
    const delivery = this.deliveryBlock(request, false);
    const number = request.traceCode ?? `SP-${shortId(request.id)}`;
    const buffer = await buildDocumentPdf({
      title: 'Solicitud de pedido',
      number,
      date: request.createdAt,
      meta: [
        ['Rubro', request.category],
        [
          'Fecha requerida',
          request.dueDate ? formatCalendarDate(request.dueDate) : null,
        ],
      ],
      issuer: party(request.buyerCompany),
      counterpartLabel: 'Para',
      counterpart,
      counterpartFallback: request.privateRequest
        ? 'Proveedores invitados por la empresa'
        : 'Proveedores de la red ATAR',
      infoBlocks: [delivery],
      lines,
      notes: [
        { title: 'Asunto', text: request.title },
        { title: 'Descripción', text: request.description },
      ],
      footerNote:
        'Solicitud emitida a través de ATAR. No constituye una orden de compra.',
    });
    return { fileName: `Solicitud-de-pedido-${number}.pdf`, buffer };
  }

  async quoteDocument(
    user: AuthUser,
    id: string,
    activeCompanyId?: string,
  ): Promise<GeneratedDocument> {
    const quote = await this.quotes.findOne(user, id, activeCompanyId);
    const request = quote.request;
    const seller = quote.sellerUserId
      ? await this.prisma.user.findUnique({
          where: { id: quote.sellerUserId },
          select: { firstName: true, lastName: true },
        })
      : null;

    const number =
      quoteTraceCode(request.traceCode, quote.traceSeq) ??
      `COT-${shortId(quote.id)}`;
    const buffer = await buildDocumentPdf({
      title: 'Cotización',
      number,
      date: quote.updatedAt,
      meta: [
        [
          'Válida hasta',
          quote.validUntil ? formatCalendarDate(quote.validUntil) : null,
        ],
        ['Ref. solicitud', request.traceCode ?? `SP-${shortId(request.id)}`],
      ],
      issuer: party(quote.supplierCompany),
      counterpartLabel: 'Cliente',
      counterpart: party(request.buyerCompany),
      infoBlocks: [
        {
          title: 'Condiciones comerciales',
          rows: [
            ['Moneda', quote.currency],
            [
              'Plazo de entrega',
              quote.leadTimeDays != null ? `${quote.leadTimeDays} días` : null,
            ],
            ['Forma de pago', quote.paymentTerms],
            [
              'Pedido mínimo',
              quote.minimumOrder != null
                ? quote.minimumOrder.toLocaleString('es-AR')
                : null,
            ],
            [
              'Validez',
              quote.validUntil
                ? `Hasta el ${formatCalendarDate(quote.validUntil)}`
                : null,
            ],
            [
              'Vendedor',
              seller ? `${seller.firstName} ${seller.lastName}`.trim() : null,
            ],
          ],
        },
        this.deliveryBlock(request, false),
      ],
      lines: this.pricedLines(
        request.items,
        quote.items,
        request,
        quote.amount,
      ),
      currency: quote.currency,
      total: quote.amount,
      notes: [
        { title: 'Referencia', text: request.title },
        { title: 'Observaciones', text: quote.technicalComment },
      ],
      footerNote: 'Cotización emitida a través de ATAR.',
    });
    return { fileName: `Cotizacion-${number}.pdf`, buffer };
  }

  async orderDocument(
    user: AuthUser,
    requestId: string,
    activeCompanyId?: string,
  ): Promise<GeneratedDocument> {
    const request = await this.requests.findOne(
      user,
      requestId,
      activeCompanyId,
    );
    const awarded = request.awardedQuote;
    if (!awarded) {
      throw new NotFoundException(
        'Esta solicitud todavía no tiene una oferta aceptada, así que no hay orden de compra.',
      );
    }

    // El proveedor solo ve la orden si la oferta aceptada es la suya.
    const isBuyerView =
      isPlatformAdmin(user) ||
      request.buyerCompanyId ===
        resolveOptionalCompanyId(user, MembershipRole.BUYER, activeCompanyId);
    if (!isBuyerView) {
      const supplierId = resolveOptionalCompanyId(
        user,
        MembershipRole.SUPPLIER,
        activeCompanyId,
      );
      if (supplierId !== awarded.supplierCompanyId) {
        throw new ForbiddenException('No tenés acceso a esta orden de compra.');
      }
    }

    const order = request.order;
    const number = order?.orderNumber ?? `OC-${shortId(request.id)}`;
    const buffer = await buildDocumentPdf({
      title: 'Orden de compra',
      number,
      date: order?.issuedAt ?? awarded.updatedAt,
      meta: [
        ['Operación', request.traceCode],
        ['OC del cliente', order?.buyerOrderNumber],
        [
          'Ref. cotización',
          quoteTraceCode(request.traceCode, awarded.traceSeq) ??
            `COT-${shortId(awarded.id)}`,
        ],
        [
          'Entrega prometida',
          order?.promisedDate ? formatCalendarDate(order.promisedDate) : null,
        ],
      ],
      issuer: party(request.buyerCompany),
      counterpartLabel: 'Proveedor',
      counterpart: party(awarded.supplierCompany),
      infoBlocks: [
        // La orden ya cierra la venta: ahi si va quien recibe y su telefono.
        this.deliveryBlock(request, true),
        {
          title: 'Condiciones',
          rows: [
            ['Moneda', awarded.currency],
            ['Forma de pago', awarded.paymentTerms],
            [
              'Plazo de entrega',
              awarded.leadTimeDays != null
                ? `${awarded.leadTimeDays} días`
                : null,
            ],
          ],
        },
      ],
      // En la orden solo va lo que efectivamente se compra.
      lines: this.pricedLines(
        request.items,
        awarded.items,
        request,
        awarded.amount,
      ).filter((line) => line.priceNote !== 'No cotizado'),
      currency: awarded.currency,
      total: awarded.amount,
      notes: [
        { title: 'Referencia', text: request.title },
        {
          title: 'El proveedor debe incluir en su factura y remito',
          text: invoiceLegend(request.traceCode, order?.buyerOrderNumber),
        },
        { title: 'Observaciones', text: order?.notes },
      ],
      signatures: ['Por el comprador', 'Recibido por el proveedor'],
      footerNote: 'Orden de compra emitida a través de ATAR.',
    });
    return { fileName: `Orden-de-compra-${fileSafe(number)}.pdf`, buffer };
  }

  // ---------------------------------------------------------------- helpers

  private requestLines(
    items: RequestItemLike[],
    request: {
      productName: string | null;
      title: string;
      quantityRequested: number | null;
      description: string;
    },
  ): DocumentLine[] {
    if (items.length > 0) {
      return items.map((item) => ({
        product: item.productName,
        detail: item.specifications,
        quantity: item.quantity,
        unit: item.unit,
      }));
    }
    return [
      {
        product: request.productName || request.title,
        detail: null,
        quantity: request.quantityRequested,
        unit: null,
      },
    ];
  }

  private pricedLines(
    items: RequestItemLike[],
    quoteItems: QuoteItemLike[],
    request: {
      productName: string | null;
      title: string;
      quantityRequested: number | null;
      description: string;
    },
    amount: number | null,
  ): DocumentLine[] {
    if (items.length === 0) {
      // Solicitud vieja de un solo producto: el total es el precio.
      const quantity = request.quantityRequested;
      return [
        {
          product: request.productName || request.title,
          quantity,
          unitPrice: amount != null && quantity ? amount / quantity : null,
          priceNote: amount != null && quantity ? null : 'Ver total',
        },
      ];
    }
    const byItem = new Map(
      quoteItems.map((item) => [item.requestItemId, item]),
    );
    return items.map((item) => {
      const quoted = byItem.get(item.id);
      const unavailable =
        !quoted || quoted.availability === QuoteItemAvailability.UNAVAILABLE;
      const detail = [
        item.specifications,
        quoted?.availability === QuoteItemAvailability.ALTERNATIVE
          ? `Alternativa ofrecida: ${quoted.note ?? ''}`.trim()
          : quoted?.note,
      ]
        .filter(Boolean)
        .join('\n');
      return {
        product: item.productName,
        detail: detail || null,
        quantity: item.quantity,
        unit: item.unit,
        unitPrice: unavailable ? null : quoted.unitPrice,
        priceNote: unavailable
          ? 'No cotizado'
          : quoted.unitPrice == null
            ? 'A confirmar'
            : null,
      };
    });
  }

  private deliveryBlock(
    request: {
      deliveryMode: string | null;
      dueDate: Date | null;
      deliveryAddress: string | null;
      deliveryCity: string | null;
      deliveryProvince: string | null;
      deliveryContactName: string | null;
      deliveryPhone: string | null;
      deliverySchedule: string | null;
      deliveryNotes: string | null;
    },
    withContact: boolean,
  ): DocumentInfoBlock {
    const place = [request.deliveryCity, request.deliveryProvince]
      .filter(Boolean)
      .join(', ');
    return {
      title: 'Entrega',
      rows: [
        [
          'Dirección',
          [request.deliveryAddress, place].filter(Boolean).join(' — ') || null,
        ],
        [
          'Cuándo',
          [
            request.deliveryMode
              ? (DELIVERY_MODE[request.deliveryMode] ?? request.deliveryMode)
              : null,
            request.dueDate ? formatCalendarDate(request.dueDate) : null,
          ]
            .filter(Boolean)
            .join(' · ') || null,
        ],
        ['Horario', request.deliverySchedule],
        ['Recibe', withContact ? request.deliveryContactName : null],
        ['Teléfono', withContact ? request.deliveryPhone : null],
        ['Notas', request.deliveryNotes],
      ],
    };
  }
}
