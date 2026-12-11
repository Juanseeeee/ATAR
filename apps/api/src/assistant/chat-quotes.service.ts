import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  CompanyType,
  ConversationContextType,
  MembershipRole,
  OpportunityStatus,
  QuoteItemAvailability,
  RequestEventType,
  RequestStatus,
} from '@prisma/client';
import type { AuthUser } from '../auth/auth-user.interface';
import { formatMoneyLabel } from '../billing/billing.util';
import { resolveSupplierWorkspace } from '../common/workspace.util';
import { ConversationsService } from '../conversations/conversations.service';
import { PrismaService } from '../prisma/prisma.service';
import { QuotesService } from '../quotes/quotes.service';
import { AssistantService } from './assistant.service';
import { ChatQuoteAi } from './chat-quote.ai';
import { CreateChatQuoteDto } from './dto/chat-quote.dto';

/** Mensajes que lee ATARIA (los más recientes) y tope de texto. */
const MAX_MESSAGES = 120;
const MAX_TRANSCRIPT_CHARS = 40_000;

export type ChatQuoteDraftLine = {
  product: string;
  category: string;
  quantity: number | null;
  unit: string;
  specifications: string;
};

/**
 * Cotizar desde el chat: el vendedor está hablando con un cliente que todavía
 * no le pidió cotización por la plataforma. ATARIA lee la conversación y arma
 * los renglones; el vendedor pone los precios y la envía. Por debajo se crea
 * una solicitud privada a nombre del cliente, dirigida solo a esta empresa, y
 * la cotización normal (comisiones, aviso al cliente, adjudicación, etc.).
 */
@Injectable()
export class ChatQuotesService {
  private readonly logger = new Logger(ChatQuotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly conversations: ConversationsService,
    private readonly quotes: QuotesService,
    private readonly assistant: AssistantService,
    private readonly ai: ChatQuoteAi,
  ) {}

  /** ATARIA lee la conversación y propone los renglones de la cotización. */
  async draft(user: AuthUser, conversationId: string) {
    const conversation = await this.loadForSupplier(user, conversationId);
    if (!this.ai.isConfigured) {
      throw new ServiceUnavailableException(
        'ATARIA no está disponible en este momento. Podés cargar la cotización a mano.',
      );
    }

    const messages = await this.prisma.conversationMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: MAX_MESSAGES,
      select: {
        senderRole: true,
        body: true,
        attachmentName: true,
        attachmentMimeType: true,
        voiceTranscript: true,
        createdAt: true,
      },
    });
    const transcript = buildTranscript(messages.reverse());
    if (!transcript) {
      return {
        buyerCompanyName: conversation.buyerName,
        nothingRequested: true,
        summary: 'Todavía no hay mensajes en esta conversación.',
        missing: [],
        lines: [] as ChatQuoteDraftLine[],
        deliveryLocation: null,
        conditions: '',
      };
    }

    const result = await this.ai.readConversation({
      catalog: await this.assistant.getCatalog(),
      transcript,
      buyerName: conversation.buyerName,
      supplierName: conversation.supplierName,
    });

    const lines: ChatQuoteDraftLine[] = result.lines.map((line) => ({
      product: line.product.trim().slice(0, 160),
      category: line.family.trim(),
      quantity:
        typeof line.quantity === 'number' && line.quantity > 0
          ? line.quantity
          : null,
      unit: line.unit.trim(),
      specifications: [
        ...line.specs
          .filter((spec) => spec.value.trim())
          .map((spec) => `${spec.field}: ${spec.value}`),
        line.notes.trim(),
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 1200),
    }));

    return {
      buyerCompanyName: conversation.buyerName,
      nothingRequested: result.nothing_requested || lines.length === 0,
      summary: result.summary.trim(),
      missing: result.missing.slice(0, 4),
      lines,
      deliveryLocation: result.delivery_location?.trim() || null,
      conditions: result.conditions.trim(),
    };
  }

  /** Crea la solicitud a nombre del cliente y la cotización, y la deja en el chat. */
  async create(
    user: AuthUser,
    conversationId: string,
    dto: CreateChatQuoteDto,
  ) {
    const conversation = await this.loadForSupplier(user, conversationId);
    const {
      supplierCompanyId,
      buyerCompanyId,
      supplierName,
      buyerName,
      isManager,
    } = conversation;
    const lines = dto.lines.map((line) => ({
      ...line,
      product: line.product.trim(),
      category: line.category?.trim() || null,
      unit: line.unit?.trim() || null,
      specifications: line.specifications?.trim() || null,
      note: line.note?.trim() || undefined,
    }));
    const title = (
      dto.title?.trim() || quoteTitle(lines.map((line) => line.product))
    ).slice(0, 160);
    const deliveryLocation = dto.deliveryLocation?.trim() || null;

    const request = await this.prisma.request.create({
      data: {
        buyerCompanyId,
        title,
        productName: lines[0].product.slice(0, 120),
        description: [
          `Cotización armada por ${supplierName} a partir de la conversación con ${buyerName}.`,
          ...lines.map((line) =>
            `• ${line.quantity} ${line.unit ?? ''} ${line.product}`
              .replace(/\s+/g, ' ')
              .trim(),
          ),
          deliveryLocation ? `Entrega: ${deliveryLocation}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        category: lines.find((line) => line.category)?.category ?? 'A medida',
        quantityRequested: lines.length === 1 ? lines[0].quantity : null,
        privateRequest: true,
        preferredSupplierName: supplierName.slice(0, 120),
        status: RequestStatus.PUBLISHED,
        deliveryCity: deliveryLocation?.slice(0, 120) ?? null,
        items: {
          create: lines.map((line, index) => ({
            position: index,
            productName: line.product,
            category: line.category,
            quantity: line.quantity,
            unit: line.unit,
            specifications: line.specifications,
          })),
        },
        targetSuppliers: { create: { supplierCompanyId } },
        events: {
          create: {
            type: RequestEventType.REQUEST_CREATED,
            title: 'Solicitud creada desde el chat',
            detail: `${supplierName} armó esta solicitud a partir de la conversación con ${buyerName} para enviarle una cotización.`,
            actorRole: MembershipRole.SUPPLIER,
            actorCompanyName: supplierName,
          },
        },
        // El vendedor que la arma queda a cargo (y cobra su comisión).
        assignments: {
          create: {
            supplierCompanyId,
            sellerUserId: isManager ? null : user.userId,
            status: isManager
              ? OpportunityStatus.UNASSIGNED
              : OpportunityStatus.ASSIGNED,
            assignedAt: isManager ? null : new Date(),
          },
        },
      },
      include: { items: { orderBy: { position: 'asc' } } },
    });

    let quote: Awaited<ReturnType<QuotesService['create']>>;
    try {
      quote = await this.quotes.create(
        user,
        request.id,
        {
          currency: dto.currency,
          leadTimeDays: dto.leadTimeDays,
          paymentTerms: dto.paymentTerms?.trim() || undefined,
          validUntil: dto.validUntil,
          minimumOrder: dto.minimumOrder,
          technicalComment: dto.technicalComment?.trim() || undefined,
          items: request.items.map((item, index) => ({
            requestItemId: item.id,
            unitPrice: lines[index].unitPrice,
            availability: QuoteItemAvailability.QUOTED,
            note: lines[index].note,
          })),
        },
        supplierCompanyId,
      );
    } catch (error) {
      // Sin cotización la solicitud no tiene sentido: se deshace.
      await this.prisma.request
        .delete({ where: { id: request.id } })
        .catch(() => undefined);
      throw error;
    }

    // Si el chat no estaba atado a nada, queda atado a esta cotización: los dos
    // ven "Ver cotización" en el encabezado.
    if (!conversation.requestId && !conversation.quoteId) {
      await this.prisma.conversation
        .update({
          where: { id: conversationId },
          data: { requestId: request.id, quoteId: quote.id },
        })
        .catch((error: unknown) =>
          this.logger.warn(
            `No se pudo vincular el chat ${conversationId} a la cotización: ${(error as Error).message}`,
          ),
        );
    }

    const total =
      typeof quote.amount === 'number'
        ? formatMoneyLabel(quote.amount, quote.currency)
        : null;
    await this.conversations
      .sendMessage(
        user,
        conversationId,
        {
          body: [
            `Te envié una cotización: ${title}.`,
            ...lines.map((line) =>
              `• ${line.quantity} ${line.unit ?? ''} ${line.product}`
                .replace(/\s+/g, ' ')
                .trim(),
            ),
            total ? `Total: ${total}.` : null,
            'La podés ver y aceptar desde «Ver cotización».',
          ]
            .filter(Boolean)
            .join('\n'),
        },
        // Al cliente ya le llegó el aviso de la cotización nueva.
        { notify: false },
      )
      .catch((error: unknown) =>
        this.logger.warn(
          `No se pudo avisar la cotización en el chat ${conversationId}: ${(error as Error).message}`,
        ),
      );

    return {
      quoteId: quote.id,
      requestId: request.id,
      amount: quote.amount,
      currency: quote.currency,
      title,
    };
  }

  /**
   * La conversación, si quien pide es del lado proveedor (dueño o vendedor
   * con acceso a ese chat) y el chat admite una cotización nueva.
   */
  private async loadForSupplier(user: AuthUser, conversationId: string) {
    // Valida acceso (incluido el alcance del vendedor sobre sus clientes).
    await this.conversations.findOne(user, conversationId, {});

    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: {
        id: true,
        contextType: true,
        requestId: true,
        quoteId: true,
        buyerCompanyId: true,
        supplierCompanyId: true,
        request: {
          select: {
            status: true,
            quotes: { select: { supplierCompanyId: true } },
          },
        },
      },
    });
    if (!conversation)
      throw new NotFoundException('Conversación no encontrada.');
    if (conversation.contextType === ConversationContextType.DIRECT) {
      throw new BadRequestException(
        'Las cotizaciones desde el chat son para conversaciones con clientes.',
      );
    }

    const workspace = resolveSupplierWorkspace(
      user,
      conversation.supplierCompanyId,
    );
    if (workspace.companyId !== conversation.supplierCompanyId) {
      throw new ForbiddenException(
        'Solo la empresa proveedora de este chat puede cotizar.',
      );
    }

    if (conversation.quoteId) {
      throw new BadRequestException(
        'En este chat ya hay una cotización: editala desde «Ver cotización».',
      );
    }

    // Si el cliente ya mandó una solicitud a esta empresa por este chat, se
    // cotiza esa (no se crea otra).
    const request = conversation.request;
    if (
      request &&
      (request.status === RequestStatus.PUBLISHED ||
        request.status === RequestStatus.REVIEWING) &&
      !request.quotes.some(
        (quote) => quote.supplierCompanyId === conversation.supplierCompanyId,
      )
    ) {
      throw new BadRequestException(
        'Este cliente ya te mandó una solicitud: cotizala desde «Ver solicitud y cotizar».',
      );
    }

    const companies = await this.prisma.company.findMany({
      where: {
        id: {
          in: [conversation.buyerCompanyId, conversation.supplierCompanyId],
        },
      },
      select: { id: true, name: true, type: true },
    });
    const buyer = companies.find(
      (company) => company.id === conversation.buyerCompanyId,
    );
    const supplier = companies.find(
      (company) => company.id === conversation.supplierCompanyId,
    );
    if (!buyer || !supplier)
      throw new NotFoundException('Empresa no encontrada.');
    if (buyer.type === CompanyType.SUPPLIER) {
      throw new BadRequestException(
        'La otra empresa de este chat no es compradora.',
      );
    }

    return {
      ...conversation,
      buyerName: buyer.name,
      supplierName: supplier.name,
      isManager: workspace.isManager,
    };
  }
}

/** La conversación como texto para ATARIA, de lo más viejo a lo más nuevo. */
export function buildTranscript(
  messages: {
    senderRole: MembershipRole;
    body: string;
    attachmentName: string | null;
    attachmentMimeType: string | null;
    voiceTranscript: string | null;
    createdAt: Date;
  }[],
) {
  const lines = messages
    .map((message) => {
      const who =
        message.senderRole === MembershipRole.BUYER ? 'CLIENTE' : 'VENDEDOR';
      const when = message.createdAt
        .toISOString()
        .slice(0, 16)
        .replace('T', ' ');
      const parts: string[] = [];
      if (message.body.trim()) parts.push(message.body.trim());
      if (message.attachmentMimeType?.startsWith('audio/')) {
        parts.push(
          message.voiceTranscript?.trim()
            ? `(nota de voz) ${message.voiceTranscript.trim()}`
            : '(nota de voz sin transcribir)',
        );
      } else if (message.attachmentName) {
        parts.push(`(adjuntó el archivo "${message.attachmentName}")`);
      }
      return parts.length ? `[${when}] ${who}: ${parts.join(' ')}` : null;
    })
    .filter((line): line is string => line !== null);

  // Si es muy larga, se queda con lo más reciente.
  let text = lines.join('\n');
  if (text.length > MAX_TRANSCRIPT_CHARS)
    text = text.slice(text.length - MAX_TRANSCRIPT_CHARS);
  return text;
}

/** "Tela tubular 90 cm" o "Tela tubular 90 cm y 2 productos más". */
export function quoteTitle(products: string[]) {
  const first = products[0] ?? 'Cotización';
  if (products.length <= 1) return first;
  const rest = products.length - 1;
  return `${first} y ${rest} ${rest === 1 ? 'producto más' : 'productos más'}`;
}
