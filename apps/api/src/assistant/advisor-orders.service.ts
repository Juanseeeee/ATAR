import {
  BadRequestException,
  Injectable,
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

export type DispatchRecipient = {
  supplierCompanyId: string;
  supplierName: string;
  /** null: la empresa no tiene un vendedor para este cliente; lo reparte el gerente. */
  sellerName: string | null;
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

@Injectable()
export class AdvisorOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requests: RequestsService,
    private readonly notifications: NotificationsService,
    private readonly locations: LocationsService,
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
   * Quien atiende a este cliente en esa empresa: el ultimo vendedor que le
   * atendio una solicitud o le escribio; si la empresa tiene un solo
   * vendedor, ese. Si no hay forma de saberlo, null (lo reparte el gerente).
   */
  async resolveSeller(supplierCompanyId: string, buyerCompanyId: string) {
    const members = await this.prisma.membership.findMany({
      where: {
        companyId: supplierCompanyId,
        role: { in: SELLING_ROLES },
        user: { status: UserStatus.ACTIVE },
      },
      select: {
        userId: true,
        role: true,
        user: { select: { firstName: true, lastName: true } },
      },
    });
    const byId = new Map(members.map((m) => [m.userId, m]));
    if (byId.size === 0) return null;
    const ids = [...byId.keys()];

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
    if (fromHistory && byId.has(fromHistory)) {
      return {
        userId: fromHistory,
        name: fullName(byId.get(fromHistory)!.user),
      };
    }

    const sellers = members.filter((m) => m.role === MembershipRole.SELLER);
    const only =
      sellers.length === 1 ? sellers[0] : byId.size === 1 ? members[0] : null;
    return only ? { userId: only.userId, name: fullName(only.user) } : null;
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

    let seller: { userId: string; name: string } | null = null;
    if (dto.sellerUserId) {
      const membership = await this.prisma.membership.findFirst({
        where: {
          userId: dto.sellerUserId,
          companyId: supplier.id,
          role: { in: SELLING_ROLES },
          user: { status: UserStatus.ACTIVE },
        },
        select: { user: { select: { firstName: true, lastName: true } } },
      });
      if (!membership) {
        throw new BadRequestException(
          'Ese vendedor ya no atiende en esa empresa.',
        );
      }
      seller = { userId: dto.sellerUserId, name: fullName(membership.user) };
    } else {
      seller = await this.resolveSeller(supplier.id, buyerCompanyId);
    }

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
    const targets = await Promise.all(
      suppliers.map(async (supplier) => ({
        supplier,
        seller: await this.resolveSeller(supplier.id, buyerCompanyId),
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

    // Cada empresa la recibe ya asignada a quien atiende a este cliente.
    await Promise.all(
      targets.map(async ({ supplier, seller }) => {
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
              href: `/dashboard/proveedor/solicitudes/${request.id}`,
              metadata: {
                requestId: request.id,
                supplierCompanyId: supplier.id,
              },
            })
            .catch(() => undefined);
        }
      }),
    );

    const recipients: DispatchRecipient[] = targets.map(
      ({ supplier, seller }) => ({
        supplierCompanyId: supplier.id,
        supplierName: supplier.name,
        sellerName: seller?.name ?? null,
      }),
    );
    return { requestId: request.id, title: request.title, mode, recipients };
  }
}
