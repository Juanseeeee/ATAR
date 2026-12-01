import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CompanyType,
  ConversationContextType,
  MembershipRole,
  NotificationType,
  OpportunityStatus,
  UserStatus,
} from '@prisma/client';
import type { AuthUser } from '../auth/auth-user.interface';
import { resolveCompanyId } from '../common/workspace.util';
import { ConversationsService } from '../conversations/conversations.service';
import { LocationsService } from '../locations/locations.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateRequestDto } from '../requests/dto/create-request.dto';
import { RequestsService } from '../requests/requests.service';
import {
  localityLabel,
  OrderLine,
  parseOrderLines,
  ResolvedLocation,
} from './order-lines';
import { normalizeText } from './assistant.service';
import {
  AdvisorRequestQuotesDto,
  AdvisorSendToSellerDto,
} from './dto/advisor-orders.dto';
import { buildOrderPdf, orderPdfFileName } from './order-pdf';

/**
 * Las dos salidas del pedido que arma ATARIA:
 *
 * - "Enviar a mi vendedor": el pedido va a una sola empresa, asignado al
 *   vendedor que ya atiende a ese cliente. El vendedor lo confirma mandando
 *   precio y plazo (cotizacion); el cliente lo acepta y pasa a pedido.
 * - "Pedir cotizaciones": la misma ficha va a los proveedores que eligio el
 *   cliente. Cada empresa la recibe por su vendedor asignado y puede cotizar
 *   todo o solo algunos renglones; el cliente compara y acepta una oferta.
 *
 * Por debajo es una solicitud privada (Request + RequestItem por renglon)
 * dirigida a esas empresas, asi que reusa la cotizacion por renglon, la
 * comparacion, la adjudicacion y la orden de compra que ya existen.
 */

/** Vendedor de una empresa con el que el comprador ya trabajo. */
export type BuyerSeller = {
  sellerUserId: string;
  sellerName: string;
  supplierCompanyId: string;
  supplierName: string;
  city: string | null;
  lastContactAt: string;
};

/** Un vendedor (o el dueño, si la empresa no tiene vendedores) que atiende clientes. */
export type SellerOption = { userId: string; name: string };

export type SupplierSellers = {
  supplierCompanyId: string;
  supplierName: string;
  sellers: SellerOption[];
  /** El que ya atiende a este cliente, o el único que hay; null: elige el cliente. */
  defaultSellerUserId: string | null;
};

export type DispatchRecipient = {
  supplierCompanyId: string;
  supplierName: string;
  /** null solo si la empresa no tiene a nadie dado de alta para atender. */
  sellerName: string | null;
  /** El chat con ese vendedor, donde quedó el mensaje con el PDF. */
  conversationId: string | null;
};

const SELLING_ROLES = [MembershipRole.SELLER, MembershipRole.SUPPLIER];
const MAX_MY_SELLERS = 8;

function fullName(user: { firstName: string; lastName: string }) {
  return `${user.firstName} ${user.lastName}`.trim();
}

function formatQuantity(line: OrderLine) {
  return line.quantity !== null
    ? `${line.quantity.toLocaleString('es-AR')} ${line.unit || 'unidades'}`
    : 'Cantidad a definir';
}

function lineSpecs(line: OrderLine) {
  return Object.entries(line.specs)
    .filter(([, value]) => value.trim())
    .map(([field, value]) => `${field}: ${value}`)
    .join('; ');
}

/** "Tela tubular 90 cm" o "Tela tubular 90 cm y 4 productos mas". */
export function orderTitle(lines: OrderLine[], mode: 'seller' | 'quotes') {
  const first = lines[0].product;
  const rest =
    lines.length > 1
      ? ` y ${lines.length - 1} ${lines.length === 2 ? 'producto más' : 'productos más'}`
      : '';
  const prefix = mode === 'seller' ? 'Pedido' : 'Cotización';
  return `${prefix}: ${first}${rest}`.slice(0, 120);
}

/** La ficha completa como texto: lo primero que lee el vendedor. */
export function orderDescription(
  lines: OrderLine[],
  location: string | null,
  buyerSaid: string | null,
) {
  const parts = [
    `Pedido armado con ATARIA (${lines.length} ${lines.length === 1 ? 'renglón' : 'renglones'}):`,
    ...lines.map((line, index) => {
      const specs = lineSpecs(line);
      return `${index + 1}. ${formatQuantity(line)} de ${line.product}${specs ? ` — ${specs}` : ''}${line.notes ? ` (${line.notes})` : ''}`;
    }),
  ];
  if (location) parts.push(`Entrega en ${location}.`);
  const said = buyerSaid?.trim();
  if (said) parts.push('', `Lo que contó el cliente: «${said}»`);
  const text = parts.join('\n');
  return text.length > 2000 ? `${text.slice(0, 1997)}...` : text;
}

/** Cada renglon como item de la solicitud (cantidad entera; si no, va en las especificaciones). */
export function orderItems(lines: OrderLine[]) {
  return lines.map((line) => {
    const wholeQuantity =
      line.quantity !== null && Number.isInteger(line.quantity)
        ? line.quantity
        : undefined;
    const details = [
      wholeQuantity === undefined && line.quantity !== null
        ? `Cantidad: ${formatQuantity(line)}`
        : '',
      line.family ? `Familia: ${line.family}` : '',
      lineSpecs(line),
      line.notes,
    ].filter(Boolean);
    return {
      productName: line.product.slice(0, 120),
      category: line.category || undefined,
      quantity: wholeQuantity,
      unit: line.unit ? line.unit.slice(0, 40) : undefined,
      specifications: details.join('\n').slice(0, 4000) || undefined,
    };
  });
}

/** El mensaje con el que el comprador le manda el pedido al vendedor por el chat. */
export function orderChatMessage(
  lines: OrderLine[],
  mode: 'seller' | 'quotes',
  sellerName: string | null,
  location: string | null,
) {
  const firstName = sellerName?.split(' ')[0];
  const hello = firstName ? `Hola ${firstName}` : 'Hola';
  const intro =
    mode === 'seller'
      ? `${hello}, te paso un pedido:`
      : `${hello}, quiero pedir una cotización de:`;
  const parts = [
    intro,
    ...lines.map((line, index) => {
      const specs = lineSpecs(line);
      return `${index + 1}. ${formatQuantity(line)} de ${line.product}${specs ? ` — ${specs}` : ''}${line.notes ? ` (${line.notes})` : ''}`;
    }),
  ];
  if (location) parts.push(`Entrega en ${location}.`);
  parts.push(
    '',
    mode === 'seller'
      ? 'Te adjunto el pedido en PDF. ¿Me confirmás precio y plazo de entrega?'
      : 'Te adjunto el detalle en PDF. Podés cotizar todo o solo algunos renglones. ¿Me pasás precio, plazo de entrega y condiciones de pago?',
  );
  const text = parts.join('\n');
  return text.length > 4000 ? `${text.slice(0, 3997)}...` : text;
}

@Injectable()
export class AdvisorOrdersService {
  private readonly logger = new Logger(AdvisorOrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly requests: RequestsService,
    private readonly notifications: NotificationsService,
    private readonly locations: LocationsService,
    private readonly conversations: ConversationsService,
  ) {}

  /**
   * Los vendedores con los que el comprador ya trabajo: le atendieron una
   * solicitud o le escribieron por el chat. Del mas reciente al mas viejo.
   */
  async mySellers(
    user: AuthUser,
    activeCompanyId?: string,
  ): Promise<BuyerSeller[]> {
    const buyerCompanyId = resolveCompanyId(
      user,
      MembershipRole.BUYER,
      activeCompanyId,
    );
    return this.sellersOf(buyerCompanyId);
  }

  async sellersOf(buyerCompanyId: string): Promise<BuyerSeller[]> {
    const [assignments, messages] = await Promise.all([
      this.prisma.requestAssignment.findMany({
        where: {
          request: { buyerCompanyId },
          sellerUserId: { not: null },
        },
        select: {
          sellerUserId: true,
          supplierCompanyId: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
      this.prisma.conversationMessage.findMany({
        where: {
          senderRole: { in: SELLING_ROLES },
          conversation: {
            buyerCompanyId,
            contextType: { not: ConversationContextType.DIRECT },
          },
        },
        select: {
          senderUserId: true,
          createdAt: true,
          conversation: { select: { supplierCompanyId: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 300,
      }),
    ]);

    const latest = new Map<
      string,
      { sellerUserId: string; supplierCompanyId: string; at: Date }
    >();
    const consider = (
      sellerUserId: string,
      supplierCompanyId: string,
      at: Date,
    ) => {
      if (supplierCompanyId === buyerCompanyId) return;
      const key = `${supplierCompanyId}:${sellerUserId}`;
      const current = latest.get(key);
      if (!current || current.at < at)
        latest.set(key, { sellerUserId, supplierCompanyId, at });
    };
    for (const a of assignments)
      consider(a.sellerUserId!, a.supplierCompanyId, a.updatedAt);
    for (const m of messages)
      consider(m.senderUserId, m.conversation.supplierCompanyId, m.createdAt);
    if (latest.size === 0) return [];

    // Solo los que siguen activos en esa empresa.
    const memberships = await this.prisma.membership.findMany({
      where: {
        OR: [...latest.values()].map((entry) => ({
          userId: entry.sellerUserId,
          companyId: entry.supplierCompanyId,
        })),
        role: { in: SELLING_ROLES },
        user: { status: UserStatus.ACTIVE },
      },
      select: {
        userId: true,
        companyId: true,
        user: { select: { firstName: true, lastName: true } },
        company: { select: { name: true, city: true } },
      },
    });
    const active = new Map(
      memberships.map((m) => [`${m.companyId}:${m.userId}`, m]),
    );

    return [...latest.entries()]
      .filter(([key]) => active.has(key))
      .sort(([, a], [, b]) => b.at.getTime() - a.at.getTime())
      .slice(0, MAX_MY_SELLERS)
      .map(([key, entry]) => {
        const membership = active.get(key)!;
        return {
          sellerUserId: entry.sellerUserId,
          sellerName: fullName(membership.user),
          supplierCompanyId: entry.supplierCompanyId,
          supplierName: membership.company.name,
          city: membership.company.city,
          lastContactAt: entry.at.toISOString(),
        };
      });
  }

  /** Los vendedores del comprador que coinciden con un nombre de persona o de empresa. */
  async findMySeller(buyerCompanyId: string, query: string | null) {
    const sellers = await this.sellersOf(buyerCompanyId);
    const wanted = normalizeText(query ?? '');
    if (!wanted) return sellers;
    return sellers.filter(
      (s) =>
        normalizeText(s.sellerName).includes(wanted) ||
        normalizeText(s.supplierName).includes(wanted) ||
        wanted.includes(normalizeText(s.supplierName)),
    );
  }

  /**
   * Quienes atienden clientes en esa empresa: sus vendedores dados de alta.
   * Una empresa sin vendedores la atiende el dueño.
   */
  async sellerCandidates(supplierCompanyId: string): Promise<SellerOption[]> {
    const members = await this.prisma.membership.findMany({
      where: {
        companyId: supplierCompanyId,
        role: { in: SELLING_ROLES },
        user: { status: UserStatus.ACTIVE },
      },
      select: {
        userId: true,
        role: true,
        createdAt: true,
        user: { select: { firstName: true, lastName: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    const sellers = members.filter((m) => m.role === MembershipRole.SELLER);
    const pool = sellers.length > 0 ? sellers : members;
    const unique = new Map(
      pool.map((m) => [m.userId, { userId: m.userId, name: fullName(m.user) }]),
    );
    return [...unique.values()];
  }

  /**
   * Quien atiende a este cliente en esa empresa: el ultimo vendedor que le
   * atendio una solicitud o le escribio; si la empresa tiene un solo
   * vendedor, ese. Si tiene varios y nunca trabajaron juntos, null: elige el
   * cliente.
   */
  async resolveSeller(
    supplierCompanyId: string,
    buyerCompanyId: string,
    candidates?: SellerOption[],
  ): Promise<SellerOption | null> {
    const pool = candidates ?? (await this.sellerCandidates(supplierCompanyId));
    if (pool.length === 0) return null;
    const ids = pool.map((c) => c.userId);

    const [assignment, message] = await Promise.all([
      this.prisma.requestAssignment.findFirst({
        where: {
          supplierCompanyId,
          sellerUserId: { in: ids },
          request: { buyerCompanyId },
        },
        orderBy: { updatedAt: 'desc' },
        select: { sellerUserId: true, updatedAt: true },
      }),
      this.prisma.conversationMessage.findFirst({
        where: {
          senderUserId: { in: ids },
          conversation: { buyerCompanyId, supplierCompanyId },
        },
        orderBy: { createdAt: 'desc' },
        select: { senderUserId: true, createdAt: true },
      }),
    ]);
    const fromHistory =
      assignment && (!message || assignment.updatedAt >= message.createdAt)
        ? assignment.sellerUserId
        : (message?.senderUserId ?? null);
    const known = pool.find((c) => c.userId === fromHistory);
    if (known) return known;
    return pool.length === 1 ? pool[0] : null;
  }

  /** Los vendedores de cada empresa elegida y cual atiende ya a este cliente. */
  async supplierSellers(
    user: AuthUser,
    supplierCompanyIds: string[],
    activeCompanyId?: string,
  ): Promise<SupplierSellers[]> {
    const buyerCompanyId = resolveCompanyId(
      user,
      MembershipRole.BUYER,
      activeCompanyId,
    );
    const suppliers = await this.suppliers(supplierCompanyIds, buyerCompanyId);
    return Promise.all(
      suppliers.map(async (supplier) => {
        const sellers = await this.sellerCandidates(supplier.id);
        const current = await this.resolveSeller(
          supplier.id,
          buyerCompanyId,
          sellers,
        );
        return {
          supplierCompanyId: supplier.id,
          supplierName: supplier.name,
          sellers,
          defaultSellerUserId: current?.userId ?? null,
        };
      }),
    );
  }

  async sendToSeller(
    user: AuthUser,
    dto: AdvisorSendToSellerDto,
    activeCompanyId?: string,
  ) {
    const buyerCompanyId = resolveCompanyId(
      user,
      MembershipRole.BUYER,
      activeCompanyId,
    );
    const lines = parseOrderLines(dto.lines);
    const [supplier] = await this.suppliers(
      [dto.supplierCompanyId],
      buyerCompanyId,
    );
    const seller = await this.pickSeller(
      supplier,
      buyerCompanyId,
      dto.sellerUserId,
    );

    return this.dispatch({
      user,
      activeCompanyId,
      buyerCompanyId,
      lines,
      mode: 'seller',
      targets: [{ supplier, seller }],
      localityId: dto.localityId,
      buyerSaid: dto.buyerSaid,
    });
  }

  async requestQuotes(
    user: AuthUser,
    dto: AdvisorRequestQuotesDto,
    activeCompanyId?: string,
  ) {
    const buyerCompanyId = resolveCompanyId(
      user,
      MembershipRole.BUYER,
      activeCompanyId,
    );
    const lines = parseOrderLines(dto.lines);
    const suppliers = await this.suppliers(
      dto.supplierCompanyIds,
      buyerCompanyId,
    );
    const chosen = new Map(
      (dto.sellers ?? []).map((c) => [c.supplierCompanyId, c.sellerUserId]),
    );
    const targets = await Promise.all(
      suppliers.map(async (supplier) => ({
        supplier,
        seller: await this.pickSeller(
          supplier,
          buyerCompanyId,
          chosen.get(supplier.id),
        ),
      })),
    );
    return this.dispatch({
      user,
      activeCompanyId,
      buyerCompanyId,
      lines,
      mode: 'quotes',
      targets,
      localityId: dto.localityId,
      buyerSaid: dto.buyerSaid,
    });
  }

  /**
   * El vendedor que recibe el pedido: el que eligio el cliente (si atiende en
   * esa empresa) o el que ya lo atiende. Si la empresa tiene varios y no hay
   * forma de saber cual, el cliente tiene que elegir.
   */
  private async pickSeller(
    supplier: { id: string; name: string },
    buyerCompanyId: string,
    sellerUserId?: string,
  ): Promise<SellerOption | null> {
    const candidates = await this.sellerCandidates(supplier.id);
    if (sellerUserId) {
      const chosen = candidates.find((c) => c.userId === sellerUserId);
      if (!chosen) {
        throw new BadRequestException(
          `Ese vendedor ya no atiende en ${supplier.name}.`,
        );
      }
      return chosen;
    }
    const seller = await this.resolveSeller(
      supplier.id,
      buyerCompanyId,
      candidates,
    );
    if (!seller && candidates.length > 1) {
      throw new BadRequestException(
        `Elegí con qué vendedor de ${supplier.name} querés hablar.`,
      );
    }
    return seller;
  }

  private async suppliers(ids: string[], buyerCompanyId: string) {
    const unique = [...new Set(ids)];
    const found = await this.prisma.company.findMany({
      where: {
        id: { in: unique, not: buyerCompanyId },
        type: { in: [CompanyType.SUPPLIER, CompanyType.HYBRID] },
      },
      select: { id: true, name: true },
    });
    if (found.length !== unique.length) {
      throw new NotFoundException(
        'Alguno de los proveedores elegidos no existe.',
      );
    }
    // En el orden en que los eligio el comprador.
    return unique.map((id) => found.find((company) => company.id === id)!);
  }

  private async location(
    buyerCompanyId: string,
    localityId?: string,
  ): Promise<ResolvedLocation | null> {
    if (localityId) {
      const locality = this.locations.findById(localityId);
      if (!locality) throw new BadRequestException('Esa localidad no existe.');
      return { localityId: locality.id, label: localityLabel(locality) };
    }
    const company = await this.prisma.company.findUnique({
      where: { id: buyerCompanyId },
      select: { localityId: true, city: true, province: true },
    });
    if (!company?.localityId || !company.city) return null;
    return {
      localityId: company.localityId,
      label: localityLabel({
        name: company.city,
        province: company.province ?? company.city,
      }),
    };
  }

  private async dispatch(params: {
    user: AuthUser;
    activeCompanyId?: string;
    buyerCompanyId: string;
    lines: OrderLine[];
    mode: 'seller' | 'quotes';
    targets: {
      supplier: { id: string; name: string };
      seller: { userId: string; name: string } | null;
    }[];
    localityId?: string;
    buyerSaid?: string;
  }) {
    const { user, lines, mode, targets, buyerCompanyId } = params;
    const location = await this.location(buyerCompanyId, params.localityId);
    const category =
      lines.find((line) => line.category)?.category || 'A medida';

    const dto: CreateRequestDto = {
      title: orderTitle(lines, mode),
      productName: lines[0].product.slice(0, 120),
      description: orderDescription(
        lines,
        location?.label ?? null,
        params.buyerSaid ?? null,
      ),
      category,
      privateRequest: true,
      preferredSupplierName:
        mode === 'seller' ? targets[0].supplier.name.slice(0, 120) : undefined,
      targetSupplierCompanyIds: targets.map((t) => t.supplier.id),
      deliveryCity: location?.label.slice(0, 120),
      items: orderItems(lines),
    };
    // Alta normal de solicitud: items, evento, destinatarios y aviso a los gerentes.
    const request = await this.requests.create(
      user,
      dto,
      params.activeCompanyId,
    );
    const buyerName = request.buyerCompany?.name ?? 'Un cliente';
    const sender = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { firstName: true, lastName: true },
    });
    const reference = request.id.slice(-6).toUpperCase();

    // Cada empresa lo recibe directo en el vendedor que atiende a este
    // cliente (sin pasar por el gerente), con el pedido en PDF por el chat.
    const recipients: DispatchRecipient[] = [];
    for (const { supplier, seller } of targets) {
      await this.prisma.requestAssignment.upsert({
        where: {
          requestId_supplierCompanyId: {
            requestId: request.id,
            supplierCompanyId: supplier.id,
          },
        },
        create: {
          requestId: request.id,
          supplierCompanyId: supplier.id,
          sellerUserId: seller?.userId ?? null,
          status: seller
            ? OpportunityStatus.ASSIGNED
            : OpportunityStatus.UNASSIGNED,
          assignedAt: seller ? new Date() : null,
        },
        update: {
          sellerUserId: seller?.userId ?? null,
          status: seller
            ? OpportunityStatus.ASSIGNED
            : OpportunityStatus.UNASSIGNED,
          assignedAt: seller ? new Date() : null,
        },
      });

      const conversationId = await this.sendOrderMessage({
        user,
        requestId: request.id,
        title: request.title,
        buyerCompanyId,
        buyerName,
        contactName: sender ? fullName(sender) : buyerName,
        supplier,
        seller,
        lines,
        mode,
        location: location?.label ?? null,
        reference,
      });

      if (seller && seller.userId !== user.userId) {
        await this.notifications
          .createForCompany({
            companyId: supplier.id,
            userIds: [seller.userId],
            type: NotificationType.REQUEST_ASSIGNED,
            title:
              mode === 'seller'
                ? `${buyerName} te mandó un pedido`
                : `${buyerName} te pidió una cotización`,
            detail: `${request.title} — ${lines.length} ${lines.length === 1 ? 'renglón' : 'renglones'}`,
            href: conversationId
              ? `/dashboard/proveedor/mensajes?c=${conversationId}`
              : `/dashboard/proveedor/solicitudes/${request.id}`,
            metadata: {
              requestId: request.id,
              supplierCompanyId: supplier.id,
              ...(conversationId ? { conversationId } : {}),
            },
          })
          .catch(() => undefined);
      }

      recipients.push({
        supplierCompanyId: supplier.id,
        supplierName: supplier.name,
        sellerName: seller?.name ?? null,
        conversationId,
      });
    }

    return { requestId: request.id, title: request.title, mode, recipients };
  }

  /**
   * Abre el chat de la solicitud con esa empresa y deja el mensaje del
   * comprador con el pedido en PDF. Si falla, la solicitud igual quedó creada
   * y asignada: el vendedor la ve en su bandeja.
   */
  private async sendOrderMessage(params: {
    user: AuthUser;
    requestId: string;
    title: string;
    buyerCompanyId: string;
    buyerName: string;
    contactName: string;
    supplier: { id: string; name: string };
    seller: SellerOption | null;
    lines: OrderLine[];
    mode: 'seller' | 'quotes';
    location: string | null;
    reference: string;
  }): Promise<string | null> {
    try {
      const existing = await this.prisma.conversation.findFirst({
        where: {
          requestId: params.requestId,
          supplierCompanyId: params.supplier.id,
          contextType: ConversationContextType.REQUEST,
        },
        select: { id: true },
      });
      const conversation =
        existing ??
        (await this.prisma.conversation.create({
          data: {
            contextType: ConversationContextType.REQUEST,
            contextTitle: params.title,
            requestId: params.requestId,
            buyerCompanyId: params.buyerCompanyId,
            supplierCompanyId: params.supplier.id,
          },
          select: { id: true },
        }));

      const pdf = await buildOrderPdf({
        mode: params.mode,
        reference: params.reference,
        date: new Date(),
        buyerName: params.buyerName,
        buyerLocation: params.location,
        contactName: params.contactName,
        supplierName: params.supplier.name,
        sellerName: params.seller?.name ?? null,
        lines: params.lines,
      });

      await this.conversations.sendMessage(
        params.user,
        conversation.id,
        {
          body: orderChatMessage(
            params.lines,
            params.mode,
            params.seller?.name ?? null,
            params.location,
          ),
          attachmentName: orderPdfFileName(params.mode, params.reference),
          attachmentMimeType: 'application/pdf',
          attachmentSize: pdf.length,
          attachmentBase64: pdf.toString('base64'),
        },
        // Al vendedor ya le llega el aviso del pedido; no se duplica.
        { notify: false },
      );
      return conversation.id;
    } catch (error) {
      this.logger.warn(
        `No se pudo dejar el pedido ${params.requestId} en el chat con ${params.supplier.id}: ${(error as Error).message}`,
      );
      return null;
    }
  }
}
