import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CompanyType,
  MembershipRole,
  NotificationType,
  OpportunityStatus,
  OrderFulfillmentStatus,
  Prisma,
  QuoteStatus,
  RequestEventType,
  RequestStatus,
} from '@prisma/client';
import { AuthUser } from '../auth/auth-user.interface';
import { BillingService } from '../billing/billing.service';
import {
  resolveCompanyId,
  resolveOptionalCompanyId,
  resolveSupplierWorkspace,
} from '../common/workspace.util';
import { NotificationsService } from '../notifications/notifications.service';
import { OperationsService } from '../operations/operations.service';
import { orderTraceCode } from '../operations/trace';
import { TraceService } from '../operations/trace.service';
import { PrismaService } from '../prisma/prisma.service';
import { AssignmentsService } from './assignments.service';
import { AdjustRequestDto } from './dto/adjust-request.dto';
import { CreateRequestDto } from './dto/create-request.dto';
import { FulfillmentAction } from './dto/update-fulfillment.dto';
import { ProgressRequestAction } from './dto/progress-request.dto';
import { UpsertOrderDto } from './dto/upsert-order.dto';

@Injectable()
export class RequestsService {
  private readonly logger = new Logger(RequestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly assignmentsService: AssignmentsService,
    private readonly billingService: BillingService,
    private readonly trace: TraceService,
    private readonly operations: OperationsService,
  ) {}

  async create(user: AuthUser, dto: CreateRequestDto, activeCompanyId?: string) {
    const buyerCompanyId = this.getCompanyIdForRole(user, MembershipRole.BUYER, activeCompanyId);
    const status = dto.status ?? RequestStatus.PUBLISHED;
    const buyerCompanyName = await this.getCompanyNameById(buyerCompanyId);

    if (status !== RequestStatus.DRAFT && status !== RequestStatus.PUBLISHED) {
      throw new BadRequestException(
        'El alta inicial del pedido solo permite estado DRAFT o PUBLISHED.',
      );
    }

    // Multi-producto: si no mandan items, se sintetiza una unica linea con los
    // campos legacy para no romper el wizard actual (una sola solicitud/producto).
    const itemsInput =
      dto.items && dto.items.length > 0
        ? dto.items
        : [
            {
              productName: dto.productName ?? dto.title,
              category: dto.category,
              quantity: dto.quantityRequested,
              specifications: dto.description,
              referenceUnitPrice: dto.referenceUnitPrice,
            },
          ];

    const created = await this.prisma.request.create({
      data: {
        buyerCompanyId,
        title: dto.title,
        productName: dto.productName,
        description: dto.description,
        category: dto.category,
        quantityRequested: dto.quantityRequested,
        referenceUnitPrice: dto.referenceUnitPrice,
        estimatedTotalCost: dto.estimatedTotalCost,
        preferredSupplierName: dto.preferredSupplierName,
        privateRequest: dto.privateRequest ?? false,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        deliveryMode: dto.deliveryMode ?? null,
        deliveryAddress: dto.deliveryAddress ?? null,
        deliveryCity: dto.deliveryCity ?? null,
        deliveryProvince: dto.deliveryProvince ?? null,
        deliveryContactName: dto.deliveryContactName ?? null,
        deliveryPhone: dto.deliveryPhone ?? null,
        deliverySchedule: dto.deliverySchedule ?? null,
        deliveryNotes: dto.deliveryNotes ?? null,
        status,
        items: {
          create: itemsInput.map((item, index) => ({
            position: index,
            productName: item.productName,
            category: item.category ?? null,
            quantity: item.quantity ?? null,
            unit: 'unit' in item ? (item.unit ?? null) : null,
            specifications: item.specifications ?? null,
            referenceUnitPrice: item.referenceUnitPrice ?? null,
          })),
        },
        events: {
          create: {
            type: RequestEventType.REQUEST_CREATED,
            title:
              status === RequestStatus.DRAFT
                ? 'Solicitud creada en borrador'
                : 'Solicitud publicada',
            detail:
              status === RequestStatus.DRAFT
                ? `La solicitud "${dto.title}" se creo como borrador.`
                : `La solicitud "${dto.title}" se publico para recibir cotizaciones.`,
            actorRole: MembershipRole.BUYER,
            actorCompanyName: buyerCompanyName ?? undefined,
          },
        },
      },
      include: {
        buyerCompany: true,
      },
    });
    // Numero unico de trazabilidad (ATAR-AAAA-NNNNNN) desde la primera consulta.
    created.traceCode = await this.trace.ensureQuietly(created.id);

    // Solicitud dirigida: si el comprador eligio proveedores y la publica, se
    // les avisa. Sin proveedores elegidos sigue siendo mercado abierto (pull).
    const targetSupplierCompanyIds = [...new Set(dto.targetSupplierCompanyIds ?? [])];

    // Persistimos los destinatarios por ID (fuente autoritativa de visibilidad
    // de una solicitud privada, en lugar del match por nombre de empresa).
    if (targetSupplierCompanyIds.length > 0) {
      await this.prisma.requestTargetSupplier.createMany({
        data: targetSupplierCompanyIds.map((supplierCompanyId) => ({
          requestId: created.id,
          supplierCompanyId,
        })),
        skipDuplicates: true,
      });
    }
    if (status === RequestStatus.PUBLISHED && targetSupplierCompanyIds.length > 0) {
      // Best-effort: una notificacion que falle no debe tumbar la creacion de
      // la solicitud (allSettled no rechaza). Push/email se manejan adentro.
      await Promise.allSettled(
        targetSupplierCompanyIds.map((companyId) =>
          this.notificationsService.createForCompany({
            companyId,
            roles: [MembershipRole.SUPPLIER],
            excludeUserId: user.userId,
            type: NotificationType.REQUEST_RECEIVED,
            title: 'Nueva solicitud de cotizacion',
            detail: `${buyerCompanyName ?? 'Un comprador'} te envio la solicitud "${created.title}".`,
            href: `/dashboard/proveedor/solicitudes/${created.id}`,
            metadata: { requestId: created.id },
          }),
        ),
      );
    } else if (status === RequestStatus.PUBLISHED && !dto.privateRequest) {
      // Mercado abierto: se avisa a las proveedoras cuyo rubro (categorias de su
      // ficha) coincide con las categorias pedidas, para que no dependan de
      // entrar a mirar. Se acota el alcance para no hacer spam.
      const categories = [
        dto.category,
        ...itemsInput.map((item) => item.category ?? undefined),
      ].filter((value): value is string => Boolean(value && value.trim()));
      await this.notifyMatchingSuppliers(created.id, created.title, categories, buyerCompanyName, user.userId);
    }

    return created;
  }

  /** Avisa a proveedoras cuyo rubro coincide con las categorias de la solicitud. */
  private async notifyMatchingSuppliers(
    requestId: string,
    requestTitle: string,
    categories: string[],
    buyerCompanyName: string | null,
    excludeUserId: string,
  ) {
    const unique = [...new Set(categories.map((c) => c.trim()).filter(Boolean))];
    if (unique.length === 0) {
      return;
    }

    const companies = await this.prisma.company.findMany({
      where: {
        type: { in: [CompanyType.SUPPLIER, CompanyType.HYBRID] },
        supplierProfile: { categories: { hasSome: unique } },
      },
      select: { id: true },
      take: 40,
    });

    await Promise.allSettled(
      companies.map((company) =>
        this.notificationsService.createForCompany({
          companyId: company.id,
          roles: [MembershipRole.SUPPLIER],
          excludeUserId,
          type: NotificationType.REQUEST_RECEIVED,
          title: 'Solicitud que coincide con tu rubro',
          detail: `${buyerCompanyName ?? 'Un comprador'} publico "${requestTitle}" en una categoria que ofreces.`,
          href: `/dashboard/proveedor/solicitudes/${requestId}`,
          metadata: { requestId },
        }),
      ),
    );
  }

  // Edicion de una solicitud existente. Solo el comprador dueño, en borrador o
  // publicada y SIN cotizaciones (editar productos/cantidades despues de recibir
  // cotizaciones las invalidaria). Reemplaza las lineas por las nuevas.
  async update(user: AuthUser, id: string, dto: CreateRequestDto, activeCompanyId?: string) {
    const buyerCompanyId = this.getCompanyIdForRole(user, MembershipRole.BUYER, activeCompanyId);

    const request = await this.prisma.request.findUnique({
      where: { id },
      include: { _count: { select: { quotes: true } } },
    });

    if (!request) {
      throw new NotFoundException('Pedido no encontrado.');
    }
    if (request.buyerCompanyId !== buyerCompanyId && !this.isAdmin(user)) {
      throw new ForbiddenException('No tenes acceso para editar este pedido.');
    }
    if (request.status !== RequestStatus.DRAFT && request.status !== RequestStatus.PUBLISHED) {
      throw new BadRequestException(
        'Solo se pueden editar solicitudes en borrador o publicadas sin adjudicar.',
      );
    }
    if (request._count.quotes > 0) {
      throw new BadRequestException('No se puede editar una solicitud que ya recibio cotizaciones.');
    }

    const itemsInput =
      dto.items && dto.items.length > 0
        ? dto.items
        : [
            {
              productName: dto.productName ?? dto.title,
              category: dto.category,
              quantity: dto.quantityRequested,
              specifications: dto.description,
              referenceUnitPrice: dto.referenceUnitPrice,
            },
          ];

    const targetSupplierCompanyIds = [...new Set(dto.targetSupplierCompanyIds ?? [])];

    await this.prisma.$transaction([
      this.prisma.requestItem.deleteMany({ where: { requestId: id } }),
      this.prisma.requestTargetSupplier.deleteMany({ where: { requestId: id } }),
      this.prisma.request.update({
        where: { id },
        data: {
          title: dto.title,
          productName: dto.productName,
          description: dto.description,
          category: dto.category,
          quantityRequested: dto.quantityRequested,
          referenceUnitPrice: dto.referenceUnitPrice,
          estimatedTotalCost: dto.estimatedTotalCost,
          preferredSupplierName: dto.preferredSupplierName,
          privateRequest: dto.privateRequest ?? false,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          deliveryMode: dto.deliveryMode ?? null,
          deliveryAddress: dto.deliveryAddress ?? null,
          deliveryCity: dto.deliveryCity ?? null,
          deliveryProvince: dto.deliveryProvince ?? null,
          deliveryContactName: dto.deliveryContactName ?? null,
          deliveryPhone: dto.deliveryPhone ?? null,
          deliverySchedule: dto.deliverySchedule ?? null,
          deliveryNotes: dto.deliveryNotes ?? null,
          items: {
            create: itemsInput.map((item, index) => ({
              position: index,
              productName: item.productName,
              category: item.category ?? null,
              quantity: item.quantity ?? null,
              unit: 'unit' in item ? (item.unit ?? null) : null,
              specifications: item.specifications ?? null,
              referenceUnitPrice: item.referenceUnitPrice ?? null,
            })),
          },
          ...(targetSupplierCompanyIds.length > 0
            ? {
                targetSuppliers: {
                  create: targetSupplierCompanyIds.map((supplierCompanyId) => ({ supplierCompanyId })),
                },
              }
            : {}),
        },
      }),
    ]);

    return this.findOne(user, id, activeCompanyId);
  }

  /**
   * Elimina una solicitud del comprador. Solo el dueño (o admin) y solo si no
   * recibió cotizaciones: si ya tiene propuestas, se corta para no borrar el
   * trabajo de los proveedores (ahí conviene cancelar, no eliminar).
   */
  async remove(user: AuthUser, id: string, activeCompanyId?: string) {
    const buyerCompanyId = this.getCompanyIdForRole(user, MembershipRole.BUYER, activeCompanyId);

    const request = await this.prisma.request.findUnique({
      where: { id },
      include: { _count: { select: { quotes: true } } },
    });

    if (!request) {
      throw new NotFoundException('Pedido no encontrado.');
    }
    if (request.buyerCompanyId !== buyerCompanyId && !this.isAdmin(user)) {
      throw new ForbiddenException('No tenes acceso para eliminar este pedido.');
    }
    if (request._count.quotes > 0) {
      throw new BadRequestException(
        'No se puede eliminar una solicitud que ya recibio cotizaciones. Cancelala en su lugar.',
      );
    }

    // RequestItem / RequestEvent / RequestAssignment se borran en cascada.
    await this.prisma.request.delete({ where: { id } });

    return { id, deleted: true };
  }

  /**
   * Cancela una solicitud abierta (con o sin cotizaciones). A diferencia de
   * `remove()` (solo sin cotizaciones), cancelar deja la solicitud en el
   * historial: rechaza las cotizaciones vigentes, marca las oportunidades de
   * los proveedores como perdidas y notifica a quienes habian cotizado.
   */
  /**
   * Ajuste puntual de una solicitud abierta: cantidades de renglones (solo si
   * todavia no recibio cotizaciones, para no dejarlas desactualizadas) o la
   * fecha de entrega (se avisa a los proveedores que ya cotizaron).
   */
  async adjust(user: AuthUser, id: string, dto: AdjustRequestDto, activeCompanyId?: string) {
    const buyerCompanyId = this.getCompanyIdForRole(user, MembershipRole.BUYER, activeCompanyId);
    const request = await this.prisma.request.findUnique({
      where: { id },
      include: {
        items: { select: { id: true } },
        quotes: { where: { status: { not: QuoteStatus.DRAFT } }, select: { supplierCompanyId: true } },
      },
    });
    if (!request) {
      throw new NotFoundException('Pedido no encontrado.');
    }
    if (request.buyerCompanyId !== buyerCompanyId && !this.isAdmin(user)) {
      throw new ForbiddenException('No tenes acceso para editar este pedido.');
    }
    const open: RequestStatus[] = [RequestStatus.DRAFT, RequestStatus.PUBLISHED, RequestStatus.REVIEWING];
    if (!open.includes(request.status)) {
      throw new BadRequestException('Solo se pueden modificar solicitudes abiertas (sin adjudicar).');
    }
    const items = dto.items ?? [];
    if (!items.length && !dto.dueDate) {
      throw new BadRequestException('No hay nada para cambiar.');
    }
    if (items.length && request.quotes.length > 0) {
      throw new BadRequestException(
        'La solicitud ya recibio cotizaciones: si cambias la cantidad quedarian desactualizadas. Cancelala y pedila de nuevo, o avisale al proveedor por el chat.',
      );
    }
    const ownItems = new Set(request.items.map((item) => item.id));
    if (items.some((item) => !ownItems.has(item.requestItemId))) {
      throw new BadRequestException('Uno de los renglones no pertenece a esta solicitud.');
    }

    await this.prisma.$transaction([
      ...items.map((item) =>
        this.prisma.requestItem.update({ where: { id: item.requestItemId }, data: { quantity: item.quantity } }),
      ),
      ...(dto.dueDate ? [this.prisma.request.update({ where: { id }, data: { dueDate: new Date(dto.dueDate) } })] : []),
    ]);

    if (dto.dueDate && request.quotes.length > 0) {
      const buyerCompanyName = await this.getCompanyNameById(buyerCompanyId);
      const date = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(dto.dueDate));
      for (const supplierCompanyId of new Set(request.quotes.map((quote) => quote.supplierCompanyId))) {
        await this.notificationsService.createForCompany({
          companyId: supplierCompanyId,
          roles: [MembershipRole.SUPPLIER],
          excludeUserId: user.userId,
          type: NotificationType.REQUEST_UPDATED,
          title: 'Cambio la fecha de entrega',
          detail: `${buyerCompanyName ?? 'El comprador'} ahora necesita ${request.title} para el ${date}.`,
          href: `/dashboard/proveedor/solicitudes/${id}`,
          metadata: { requestId: id },
        });
      }
    }
    return this.findOne(user, id, activeCompanyId);
  }

  async cancel(user: AuthUser, id: string, activeCompanyId?: string) {
    const buyerCompanyId = this.getCompanyIdForRole(user, MembershipRole.BUYER, activeCompanyId);
    const buyerCompanyName = await this.getCompanyNameById(buyerCompanyId);

    const request = await this.prisma.request.findUnique({
      where: { id },
      include: {
        quotes: { include: { supplierCompany: true } },
      },
    });

    if (!request) {
      throw new NotFoundException('Pedido no encontrado.');
    }
    if (request.buyerCompanyId !== buyerCompanyId && !this.isAdmin(user)) {
      throw new ForbiddenException('No tenes acceso para cancelar este pedido.');
    }
    const cancellable: RequestStatus[] = [
      RequestStatus.DRAFT,
      RequestStatus.PUBLISHED,
      RequestStatus.REVIEWING,
    ];
    if (!cancellable.includes(request.status)) {
      throw new BadRequestException(
        'Solo se pueden cancelar solicitudes abiertas (sin adjudicar). Un pedido ya adjudicado se gestiona desde su orden.',
      );
    }

    await this.prisma.$transaction([
      this.prisma.request.update({
        where: { id },
        data: { status: RequestStatus.CANCELLED },
      }),
      this.prisma.quote.updateMany({
        where: { requestId: id, status: { in: [QuoteStatus.SUBMITTED, QuoteStatus.DRAFT] } },
        data: { status: QuoteStatus.REJECTED },
      }),
      this.prisma.requestAssignment.updateMany({
        where: { requestId: id },
        data: { status: OpportunityStatus.LOST },
      }),
      this.prisma.requestEvent.create({
        data: {
          requestId: id,
          type: RequestEventType.REQUEST_CANCELLED,
          title: 'Solicitud cancelada',
          detail: `${buyerCompanyName ?? 'El comprador'} cancelo la solicitud ${request.title}.`,
          actorRole: MembershipRole.BUYER,
          actorCompanyName: buyerCompanyName ?? undefined,
        },
      }),
    ]);

    // Avisa a los proveedores que habian cotizado que la solicitud se cerro.
    const notifiedCompanies = new Set<string>();
    for (const quote of request.quotes) {
      if (notifiedCompanies.has(quote.supplierCompanyId)) {
        continue;
      }
      notifiedCompanies.add(quote.supplierCompanyId);
      await this.notificationsService.createForCompany({
        companyId: quote.supplierCompanyId,
        roles: [MembershipRole.SUPPLIER],
        excludeUserId: user.userId,
        type: NotificationType.REQUEST_CANCELLED,
        title: 'Solicitud cancelada',
        detail: `${buyerCompanyName ?? 'El comprador'} cancelo la solicitud ${request.title}.`,
        href: `/dashboard/proveedor/solicitudes/${id}`,
        metadata: { requestId: id },
      });
    }

    return this.findOne(user, id, activeCompanyId);
  }

  async findMine(user: AuthUser, activeCompanyId?: string) {
    const buyerCompanyId = this.getCompanyIdForRole(user, MembershipRole.BUYER, activeCompanyId);

    return this.prisma.request.findMany({
      where: {
        buyerCompanyId,
      },
      include: {
        buyerCompany: true,
        awardedQuote: {
          include: {
            supplierCompany: true,
          },
        },
        order: true,
        // Los listados del comprador muestran cantidad, proveedores que
        // respondieron y la mejor oferta: necesitan items y cotizaciones.
        items: true,
        quotes: {
          where: { status: { not: QuoteStatus.DRAFT } },
          include: { supplierCompany: true },
        },
        _count: {
          select: {
            quotes: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async findOpen(user: AuthUser, activeCompanyId?: string) {
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    const supplierCompanyId = workspace.companyId;
    const supplierCompanyName = await this.getCompanyNameById(supplierCompanyId);

    // Misma regla que el detalle y la cotizacion: una privada es visible si la
    // empresa es destinataria por ID (o, en las viejas sin destinatarios, por
    // nombre).
    const visible: Prisma.RequestWhereInput = {
      status: {
        in: [RequestStatus.PUBLISHED, RequestStatus.REVIEWING],
      },
      OR: [
        {
          privateRequest: false,
        },
        {
          privateRequest: true,
          targetSuppliers: { some: { supplierCompanyId } },
        },
        ...(supplierCompanyName
          ? [
              {
                privateRequest: true,
                targetSuppliers: { none: {} },
                preferredSupplierName: {
                  contains: supplierCompanyName,
                  mode: 'insensitive' as const,
                },
              },
            ]
          : []),
      ],
    };

    return this.prisma.request.findMany({
      // El trato es entre el cliente y su vendedor: a un vendedor no le
      // aparece lo que el cliente le mando a otro vendedor de la empresa.
      where: workspace.isManager
        ? visible
        : {
            AND: [
              visible,
              {
                NOT: {
                  assignments: {
                    some: {
                      supplierCompanyId,
                      AND: [{ sellerUserId: { not: null } }, { NOT: { sellerUserId: user.userId } }],
                    },
                  },
                },
              },
            ],
          },
      include: {
        buyerCompany: true,
        items: { orderBy: { position: 'asc' } },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async award(user: AuthUser, id: string, quoteId: string, activeCompanyId?: string) {
    const buyerCompanyId = this.getCompanyIdForRole(user, MembershipRole.BUYER, activeCompanyId);
    const buyerCompanyName = await this.getCompanyNameById(buyerCompanyId);

    const request = await this.prisma.request.findUnique({
      where: { id },
      include: {
        buyerCompany: true,
        quotes: {
          include: {
            supplierCompany: true,
          },
        },
      },
    });

    if (!request) {
      throw new NotFoundException('Pedido no encontrado.');
    }

    if (request.buyerCompanyId !== buyerCompanyId && !this.isAdmin(user)) {
      throw new ForbiddenException('No tenes acceso para adjudicar este pedido.');
    }

    if (request.status === RequestStatus.AWARDED || request.awardedQuoteId) {
      throw new BadRequestException('Este pedido ya fue adjudicado.');
    }

    const selectedQuote = request.quotes.find((quote) => quote.id === quoteId);
    if (!selectedQuote) {
      throw new BadRequestException('La cotizacion seleccionada no pertenece a este pedido.');
    }

    if (selectedQuote.status !== QuoteStatus.SUBMITTED) {
      throw new BadRequestException('Solo se pueden adjudicar cotizaciones enviadas.');
    }

    await this.prisma.$transaction([
      this.prisma.quote.update({
        where: { id: selectedQuote.id },
        data: {
          status: QuoteStatus.AWARDED,
        },
      }),
      this.prisma.quote.updateMany({
        where: {
          requestId: id,
          id: {
            not: selectedQuote.id,
          },
          status: {
            in: [QuoteStatus.DRAFT, QuoteStatus.SUBMITTED],
          },
        },
        data: {
          status: QuoteStatus.REJECTED,
        },
      }),
      this.prisma.request.update({
        where: { id },
        data: {
          status: RequestStatus.AWARDED,
          awardedQuoteId: selectedQuote.id,
        },
      }),
      this.prisma.requestEvent.create({
        data: {
          requestId: id,
          type: RequestEventType.REQUEST_AWARDED,
          title: 'Solicitud adjudicada',
          detail: `Se adjudico la solicitud a ${selectedQuote.supplierCompany?.name ?? 'un proveedor'} por ${selectedQuote.currency} ${selectedQuote.amount ?? 'a convenir'}.`,
          actorRole: MembershipRole.BUYER,
          actorCompanyName: buyerCompanyName ?? undefined,
        },
      }),
    ]);

    const updatedRequest = await this.prisma.request.findUnique({
      where: { id },
      include: {
        buyerCompany: true,
        awardedQuote: {
          include: {
            supplierCompany: true,
          },
        },
        order: true,
        quotes: {
          include: {
            supplierCompany: true,
          },
          orderBy: {
            createdAt: 'asc',
          },
        },
        events: {
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    // El pipeline comercial de cada proveedora se cierra con el resultado:
    // ganada para la adjudicada, perdida para el resto.
    await this.assignmentsService.syncStatusesAfterAward(id, selectedQuote.supplierCompanyId);

    if (selectedQuote.supplierCompanyId) {
      await this.notificationsService.createForCompany({
        companyId: selectedQuote.supplierCompanyId,
        roles: [MembershipRole.SUPPLIER],
        excludeUserId: user.userId,
        type: NotificationType.QUOTE_AWARDED,
        title: 'Ganaste la cotizacion',
        detail: `${request.title} fue adjudicada a tu empresa. Falta que el comprador emita la orden de compra: te avisamos apenas llegue.`,
        href: `/dashboard/proveedor/cotizaciones/${selectedQuote.id}`,
        metadata: {
          requestId: id,
          quoteId: selectedQuote.id,
        },
      });
    }

    const rejectedQuotes = request.quotes.filter((quote) => quote.id !== selectedQuote.id);
    await Promise.all(
      rejectedQuotes.map((quote) =>
        this.notificationsService.createForCompany({
          companyId: quote.supplierCompanyId,
          roles: [MembershipRole.SUPPLIER],
          excludeUserId: user.userId,
          type: NotificationType.QUOTE_REJECTED,
          title: 'Cotizacion no adjudicada',
          detail: `La solicitud ${request.title} fue adjudicada a otro proveedor.`,
          href: `/dashboard/proveedor/cotizaciones/${quote.id}`,
          metadata: {
            requestId: id,
            quoteId: quote.id,
          },
        }),
      ),
    );

    return updatedRequest;
  }

  async progress(user: AuthUser, id: string, action: ProgressRequestAction, activeCompanyId?: string) {
    const buyerCompanyId = this.getCompanyIdForRole(user, MembershipRole.BUYER, activeCompanyId);
    const buyerCompanyName = await this.getCompanyNameById(buyerCompanyId);

    const request = await this.prisma.request.findUnique({
      where: { id },
      include: {
        order: true,
        awardedQuote: {
          include: {
            supplierCompany: true,
          },
        },
      },
    });

    if (!request) {
      throw new NotFoundException('Pedido no encontrado.');
    }

    if (request.buyerCompanyId !== buyerCompanyId && !this.isAdmin(user)) {
      throw new ForbiddenException('No tenes acceso para actualizar este pedido.');
    }

    if (!request.awardedQuoteId || !request.awardedQuote) {
      throw new BadRequestException('La solicitud debe estar adjudicada antes de avanzar comercialmente.');
    }

    // Confirmar recepcion: todo lo que esta en camino llega conforme. Las
    // entregas parciales, la comision por entrega y el cierre de la orden los
    // maneja OperationsService (con diferencias se usa el detalle de entregas).
    if (action === 'CONFIRM_RECEIPT') {
      if (request.status !== RequestStatus.ORDER_ISSUED || !request.order) {
        throw new BadRequestException('La orden de compra no está activa.');
      }
      await this.operations.confirmAllInTransit(user, id, activeCompanyId);
      return this.prisma.request.findUnique({
        where: { id },
        include: {
          buyerCompany: true,
          awardedQuote: { include: { supplierCompany: true } },
          order: true,
          quotes: { include: { supplierCompany: true }, orderBy: { createdAt: 'asc' } },
          events: { orderBy: { createdAt: 'desc' } },
        },
      });
    }

    // La OC nace con el codigo de la operacion (ATAR-AAAA-NNNNNN-OC01).
    const traceCode = action === 'ISSUE_ORDER' ? await this.trace.ensureQuietly(id) : null;

    const nextState = this.resolveProgressTransition(request.status, action);
    const eventData = this.buildProgressEvent(action, request.awardedQuote, buyerCompanyName);
    const orderUpsert =
      action === 'ISSUE_ORDER'
        ? this.prisma.purchaseOrder.upsert({
            where: {
              requestId: id,
            },
            create: {
              requestId: id,
              orderNumber: orderTraceCode(traceCode) ?? this.generateOrderNumber(id),
              fulfillmentStatus: OrderFulfillmentStatus.ISSUED,
            },
            update: {
              fulfillmentStatus: OrderFulfillmentStatus.ISSUED,
            },
          })
        : null;

    await this.prisma.$transaction([
      this.prisma.request.update({
        where: { id },
        data: {
          status: nextState,
        },
      }),
      this.prisma.requestEvent.create({
        data: {
          requestId: id,
          ...eventData,
          actorRole: MembershipRole.BUYER,
          actorCompanyName: buyerCompanyName ?? undefined,
        },
      }),
      ...(orderUpsert ? [orderUpsert] : []),
    ]);

    const updatedRequest = await this.prisma.request.findUnique({
      where: { id },
      include: {
        buyerCompany: true,
        awardedQuote: {
          include: {
            supplierCompany: true,
          },
        },
        order: true,
        quotes: {
          include: {
            supplierCompany: true,
          },
          orderBy: {
            createdAt: 'asc',
          },
        },
        events: {
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    const notificationByAction: Record<
      ProgressRequestAction,
      { type: NotificationType; title: string; detail: string }
    > = {
      START_NEGOTIATION: {
        type: NotificationType.NEGOTIATION_STARTED,
        title: 'Negociacion iniciada',
        detail: `${buyerCompanyName ?? 'El comprador'} inicio una negociacion sobre ${request.title}.`,
      },
      ISSUE_ORDER: {
        type: NotificationType.ORDER_ISSUED,
        title: 'Recibiste la orden de compra',
        detail: `${buyerCompanyName ?? 'El comprador'} emitio la orden de compra de ${request.title}. Confirmala para empezar a preparar el pedido.`,
      },
      CONFIRM_RECEIPT: {
        type: NotificationType.REQUEST_COMPLETED,
        title: 'Operacion completada',
        detail: `${buyerCompanyName ?? 'El comprador'} confirmo que recibio ${request.title}. La operacion quedo cerrada.`,
      },
    };
    const { type: notificationType, title: notificationTitle, detail: notificationDetail } =
      notificationByAction[action];

    if (request.awardedQuote?.supplierCompanyId) {
      await this.notificationsService.createForCompany({
        companyId: request.awardedQuote.supplierCompanyId,
        roles: [MembershipRole.SUPPLIER],
        excludeUserId: user.userId,
        type: notificationType,
        title: notificationTitle,
        detail: notificationDetail,
        // Desde la OC, el seguimiento del proveedor vive en Pedidos.
        href:
          action === 'START_NEGOTIATION'
            ? `/dashboard/proveedor/cotizaciones/${request.awardedQuote.id}`
            : `/dashboard/proveedor/pedidos/${id}`,
        metadata: {
          requestId: id,
          quoteId: request.awardedQuote.id,
        },
      });
    }

    return updatedRequest;
  }

  async upsertOrder(user: AuthUser, id: string, dto: UpsertOrderDto, activeCompanyId?: string) {
    const buyerCompanyId = this.getCompanyIdForRole(user, MembershipRole.BUYER, activeCompanyId);
    const buyerCompanyName = await this.getCompanyNameById(buyerCompanyId);

    const request = await this.prisma.request.findUnique({
      where: { id },
      include: {
        order: true,
      },
    });

    if (!request) {
      throw new NotFoundException('Pedido no encontrado.');
    }

    if (request.buyerCompanyId !== buyerCompanyId && !this.isAdmin(user)) {
      throw new ForbiddenException('No tenes acceso para actualizar la orden de este pedido.');
    }

    if (request.status !== RequestStatus.ORDER_ISSUED) {
      throw new BadRequestException('La orden solo puede editarse cuando la solicitud ya esta emitida.');
    }

    // El numero de ATAR no cambia; el del comprador (si usa el suyo) va aparte.
    const nextOrderNumber =
      request.order?.orderNumber ?? orderTraceCode(await this.trace.ensureQuietly(id)) ?? this.generateOrderNumber(id);
    const buyerOrderNumber = (dto.buyerOrderNumber ?? dto.orderNumber)?.trim();

    await this.prisma.$transaction([
      this.prisma.purchaseOrder.upsert({
        where: {
          requestId: id,
        },
        create: {
          requestId: id,
          orderNumber: nextOrderNumber,
          buyerOrderNumber: buyerOrderNumber || null,
          promisedDate: dto.promisedDate ? new Date(dto.promisedDate) : undefined,
          notes: dto.notes,
          fulfillmentStatus: OrderFulfillmentStatus.ISSUED,
        },
        // fulfillmentStatus NO se toca en el update: lo maneja solo el proveedor
        // via updateFulfillment. El comprador edita unicamente datos operativos.
        update: {
          ...(buyerOrderNumber !== undefined ? { buyerOrderNumber: buyerOrderNumber || null } : {}),
          promisedDate:
            typeof dto.promisedDate === 'string' ? new Date(dto.promisedDate) : request.order?.promisedDate,
          notes: dto.notes ?? request.order?.notes ?? undefined,
        },
      }),
      this.prisma.requestEvent.create({
        data: {
          requestId: id,
          type: RequestEventType.ORDER_UPDATED,
          title: 'Orden actualizada',
          detail: `${buyerCompanyName ?? 'El comprador'} actualizo los datos operativos de la orden.`,
          actorRole: MembershipRole.BUYER,
          actorCompanyName: buyerCompanyName ?? undefined,
        },
      }),
    ]);

    const updatedRequest = await this.prisma.request.findUnique({
      where: { id },
      include: {
        buyerCompany: true,
        awardedQuote: {
          include: {
            supplierCompany: true,
          },
        },
        order: true,
        quotes: {
          include: {
            supplierCompany: true,
          },
          orderBy: {
            createdAt: 'asc',
          },
        },
        events: {
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    const awardedQuote = await this.prisma.quote.findUnique({
      where: { id: request.awardedQuoteId ?? '' },
      select: {
        id: true,
        supplierCompanyId: true,
      },
    });

    if (awardedQuote?.supplierCompanyId) {
      await this.notificationsService.createForCompany({
        companyId: awardedQuote.supplierCompanyId,
        roles: [MembershipRole.SUPPLIER],
        excludeUserId: user.userId,
        type: NotificationType.ORDER_UPDATED,
        title: 'Orden actualizada',
        detail: `${buyerCompanyName ?? 'El comprador'} actualizo la orden de ${request.title}.`,
        href: `/dashboard/proveedor/cotizaciones/${awardedQuote.id}`,
        metadata: {
          requestId: id,
          quoteId: awardedQuote.id,
        },
      });
    }

    return updatedRequest;
  }

  async updateFulfillment(user: AuthUser, id: string, action: FulfillmentAction, activeCompanyId?: string) {
    const supplierCompanyId = this.getCompanyIdForRole(user, MembershipRole.SUPPLIER, activeCompanyId);
    const supplierCompanyName = await this.getCompanyNameById(supplierCompanyId);

    const request = await this.prisma.request.findUnique({
      where: { id },
      include: {
        order: true,
        awardedQuote: {
          include: {
            supplierCompany: true,
          },
        },
      },
    });

    if (!request) {
      throw new NotFoundException('Pedido no encontrado.');
    }

    if (!request.awardedQuote || request.awardedQuote.supplierCompanyId !== supplierCompanyId) {
      throw new ForbiddenException('Solo el proveedor adjudicado puede actualizar el cumplimiento de esta orden.');
    }

    // La orden de compra la emite el comprador: sin OC el proveedor no puede
    // arrancar (asi el flujo queda claro para los dos lados).
    if (!request.order || request.status !== RequestStatus.ORDER_ISSUED) {
      throw new BadRequestException(
        'Todavia falta que el comprador emita la orden de compra. Te avisamos apenas llegue.',
      );
    }

    const transition = this.resolveFulfillmentTransition(
      request.order?.fulfillmentStatus ?? OrderFulfillmentStatus.ISSUED,
      action,
    );

    await this.prisma.$transaction([
      this.prisma.purchaseOrder.update({
        where: {
          requestId: id,
        },
        data: {
          fulfillmentStatus: transition.nextStatus,
        },
      }),
      this.prisma.requestEvent.create({
        data: {
          requestId: id,
          type: transition.eventType,
          title: transition.title,
          detail: `${supplierCompanyName ?? 'El proveedor adjudicado'} ${transition.detailSuffix}.`,
          actorRole: MembershipRole.SUPPLIER,
          actorCompanyName: supplierCompanyName ?? undefined,
        },
      }),
    ]);

    // "Marcar como despachado" sin detalle: sale todo el saldo en una entrega
    // (con su QR de recepcion). Las parciales se informan desde el pedido.
    if (action === 'MARK_DISPATCHED') {
      await this.operations
        .dispatchRemaining(id, user.userId, { notify: false })
        .catch((error: unknown) =>
          this.logger.warn(`No se pudo registrar la entrega de ${id}: ${error instanceof Error ? error.message : String(error)}`),
        );
    }

    const updatedRequest = await this.prisma.request.findUnique({
      where: { id },
      include: {
        buyerCompany: true,
        awardedQuote: {
          include: {
            supplierCompany: true,
          },
        },
        order: true,
        quotes: {
          include: {
            supplierCompany: true,
          },
          orderBy: {
            createdAt: 'asc',
          },
        },
        events: {
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    await this.notificationsService.createForCompany({
      companyId: request.buyerCompanyId,
      roles: [MembershipRole.BUYER],
      excludeUserId: user.userId,
      type: NotificationType.FULFILLMENT_UPDATED,
      title:
        transition.nextStatus === OrderFulfillmentStatus.DELIVERED
          ? 'Pedido entregado: confirma la recepcion'
          : transition.title,
      detail: this.buyerFulfillmentDetail(
        transition.nextStatus,
        supplierCompanyName ?? 'El proveedor',
        request.title,
      ),
      href: `/dashboard/comprador/solicitudes/${id}`,
      metadata: {
        requestId: id,
        supplierCompanyId,
        fulfillmentStatus: transition.nextStatus,
      },
    });

    return updatedRequest;
  }

  async findOne(user: AuthUser, id: string, activeCompanyId?: string) {
    const request = await this.prisma.request.findUnique({
      where: { id },
      include: {
        items: { orderBy: { position: 'asc' } },
        awardedQuote: {
          include: {
            supplierCompany: { include: { supplierProfile: { select: { supplierRole: true } } } },
            items: true,
          },
        },
        order: true,
        buyerCompany: true,
        quotes: {
          include: {
            supplierCompany: { include: { supplierProfile: { select: { supplierRole: true } } } },
            items: true,
          },
        },
        events: {
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    if (!request) {
      throw new NotFoundException('Pedido no encontrado.');
    }

    if (this.isAdmin(user) || request.buyerCompanyId === this.getOptionalCompanyId(user, MembershipRole.BUYER, activeCompanyId)) {
      return request;
    }

    const supplierCompanyId = this.getOptionalCompanyId(user, MembershipRole.SUPPLIER, activeCompanyId);
    if (!supplierCompanyId) {
      throw new ForbiddenException('No tenes acceso a este pedido.');
    }

    if (request.privateRequest) {
      // Destinatario por ID (autoritativo); fallback legacy a nombre exacto solo
      // si la solicitud no tiene destinatarios por ID cargados.
      const target = await this.prisma.requestTargetSupplier.findUnique({
        where: { requestId_supplierCompanyId: { requestId: id, supplierCompanyId } },
        select: { id: true },
      });
      let allowed = Boolean(target);
      if (!allowed) {
        const targetCount = await this.prisma.requestTargetSupplier.count({ where: { requestId: id } });
        if (targetCount === 0) {
          const supplierCompanyName = await this.getCompanyNameById(supplierCompanyId);
          allowed = this.matchesPreferredSupplier(request.preferredSupplierName, supplierCompanyName);
        }
      }
      if (!allowed) {
        throw new ForbiddenException('El pedido es privado y no esta disponible para este proveedor.');
      }
    }

    return {
      ...request,
      quotes: request.quotes.filter((quote) => quote.supplierCompanyId === supplierCompanyId),
    };
  }

  async findQuotes(user: AuthUser, id: string, activeCompanyId?: string) {
    const buyerCompanyId = this.getCompanyIdForRole(user, MembershipRole.BUYER, activeCompanyId);

    const request = await this.prisma.request.findUnique({
      where: { id },
      select: {
        id: true,
        buyerCompanyId: true,
      },
    });

    if (!request) {
      throw new NotFoundException('Pedido no encontrado.');
    }

    if (request.buyerCompanyId !== buyerCompanyId && !this.isAdmin(user)) {
      throw new ForbiddenException('No tenes acceso a las cotizaciones de este pedido.');
    }

    return this.prisma.quote.findMany({
      where: {
        requestId: id,
      },
      include: {
        supplierCompany: true,
        items: true,
      },
      orderBy: {
        createdAt: 'asc',
      },
    });
  }

  private getCompanyIdForRole(user: AuthUser, role: MembershipRole, activeCompanyId?: string) {
    return resolveCompanyId(user, role, activeCompanyId);
  }

  private getOptionalCompanyId(user: AuthUser, role: MembershipRole, activeCompanyId?: string) {
    return resolveOptionalCompanyId(user, role, activeCompanyId);
  }

  private async getCompanyNameById(companyId: string) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: {
        name: true,
      },
    });

    return company?.name ?? null;
  }

  private resolveProgressTransition(
    currentStatus: RequestStatus,
    action: ProgressRequestAction,
  ) {
    if (action === 'START_NEGOTIATION') {
      if (currentStatus !== RequestStatus.AWARDED) {
        throw new BadRequestException('Solo podes iniciar negociacion sobre solicitudes adjudicadas.');
      }

      return RequestStatus.NEGOTIATING;
    }

    if (action === 'ISSUE_ORDER') {
      if (
        currentStatus !== RequestStatus.AWARDED &&
        currentStatus !== RequestStatus.NEGOTIATING
      ) {
        throw new BadRequestException(
          'Solo podes emitir la orden sobre solicitudes adjudicadas o en negociacion.',
        );
      }

      return RequestStatus.ORDER_ISSUED;
    }

    if (action === 'CONFIRM_RECEIPT') {
      if (currentStatus !== RequestStatus.ORDER_ISSUED) {
        throw new BadRequestException('Solo podes confirmar la recepcion de una orden emitida.');
      }

      return RequestStatus.COMPLETED;
    }

    throw new BadRequestException('Accion de progreso no soportada.');
  }

  private buildProgressEvent(
    action: ProgressRequestAction,
    awardedQuote: {
      supplierCompany?: {
        name: string;
      } | null;
    } | null,
    actorCompanyName: string | null,
  ) {
    if (action === 'START_NEGOTIATION') {
      return {
        type: RequestEventType.NEGOTIATION_STARTED,
        title: 'Negociacion iniciada',
        detail: `${actorCompanyName ?? 'El comprador'} inicio una instancia de negociacion con ${awardedQuote?.supplierCompany?.name ?? 'el proveedor adjudicado'}.`,
      };
    }

    if (action === 'CONFIRM_RECEIPT') {
      return {
        type: RequestEventType.REQUEST_COMPLETED,
        title: 'Recepcion confirmada',
        detail: `${actorCompanyName ?? 'El comprador'} confirmo la recepcion del pedido. Operacion completada.`,
      };
    }

    return {
      type: RequestEventType.ORDER_ISSUED,
      title: 'Orden emitida',
      detail: `${actorCompanyName ?? 'El comprador'} emitio la orden comercial para ${awardedQuote?.supplierCompany?.name ?? 'el proveedor adjudicado'}.`,
    };
  }

  private resolveFulfillmentTransition(
    currentStatus: OrderFulfillmentStatus,
    action: FulfillmentAction,
  ) {
    if (action === 'CONFIRM_ORDER') {
      if (currentStatus !== OrderFulfillmentStatus.ISSUED) {
        throw new BadRequestException('Solo se puede confirmar una orden emitida.');
      }

      return {
        nextStatus: OrderFulfillmentStatus.CONFIRMED,
        eventType: RequestEventType.ORDER_CONFIRMED,
        title: 'Orden confirmada',
        detailSuffix: 'confirmo la orden y su recepcion operativa',
      };
    }

    if (action === 'START_PRODUCTION') {
      if (currentStatus !== OrderFulfillmentStatus.CONFIRMED) {
        throw new BadRequestException('La produccion solo puede iniciarse sobre una orden confirmada.');
      }

      return {
        nextStatus: OrderFulfillmentStatus.IN_PRODUCTION,
        eventType: RequestEventType.PRODUCTION_STARTED,
        title: 'Produccion iniciada',
        detailSuffix: 'inicio la produccion o preparacion del pedido',
      };
    }

    if (action === 'MARK_DISPATCHED') {
      if (currentStatus !== OrderFulfillmentStatus.IN_PRODUCTION) {
        throw new BadRequestException('Solo se puede despachar una orden en produccion.');
      }

      return {
        nextStatus: OrderFulfillmentStatus.DISPATCHED,
        eventType: RequestEventType.ORDER_DISPATCHED,
        title: 'Pedido despachado',
        detailSuffix: 'marco la orden como despachada',
      };
    }

    if (currentStatus !== OrderFulfillmentStatus.DISPATCHED) {
      throw new BadRequestException('Solo se puede marcar como entregada una orden despachada.');
    }

    return {
      nextStatus: OrderFulfillmentStatus.DELIVERED,
      eventType: RequestEventType.ORDER_DELIVERED,
      title: 'Pedido entregado',
      detailSuffix: 'confirmo la entrega del pedido',
    };
  }

  /** Texto del aviso al comprador en cada etapa del pedido. */
  private buyerFulfillmentDetail(
    status: OrderFulfillmentStatus,
    supplierName: string,
    title: string,
  ) {
    switch (status) {
      case OrderFulfillmentStatus.CONFIRMED:
        return `${supplierName} confirmo tu orden de compra de ${title}. Ya esta en marcha.`;
      case OrderFulfillmentStatus.IN_PRODUCTION:
        return `${supplierName} empezo a preparar ${title}.`;
      case OrderFulfillmentStatus.DISPATCHED:
        return `${supplierName} despacho ${title}. Cuando lo recibas, confirmalo en ATAR.`;
      case OrderFulfillmentStatus.DELIVERED:
        return `${supplierName} marco ${title} como entregado. Confirma que lo recibiste para cerrar la operacion.`;
      default:
        return `${supplierName} actualizo el estado de ${title}.`;
    }
  }

  private generateOrderNumber(requestId: string) {
    const compactDate = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return `ATAR-${compactDate}-${requestId.slice(-6).toUpperCase()}`;
  }

  private matchesPreferredSupplier(
    preferredSupplierName: string | null | undefined,
    supplierCompanyName: string | null,
  ) {
    if (!preferredSupplierName || !supplierCompanyName) {
      return false;
    }

    return preferredSupplierName
      .split('|')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
      .includes(supplierCompanyName.trim().toLowerCase());
  }

  private isAdmin(user: AuthUser) {
    return user.memberships.some((item) => item.role === MembershipRole.ADMIN);
  }
}
