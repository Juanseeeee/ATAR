import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  MembershipRole,
  NotificationType,
  OpportunityStatus,
  Prisma,
  QuoteStatus,
  RequestStatus,
  UserStatus,
} from '@prisma/client';
import type { AuthUser } from '../auth/auth-user.interface';
import {
  assertManager,
  resolveSupplierWorkspace,
  type Workspace,
} from '../common/workspace.util';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { AssignRequestDto } from './dto/assign-request.dto';
import { InboxQueryDto } from './dto/inbox-query.dto';

const OPEN_REQUEST_STATUSES = [RequestStatus.PUBLISHED, RequestStatus.REVIEWING];

/**
 * Capa comercial del proveedor: bandeja de oportunidades, asignacion a
 * vendedores y metricas del equipo.
 *
 * La solicitud (Request) sigue perteneciendo al comprador. Lo que agrega este
 * servicio es el registro RequestAssignment: el estado de esa solicitud dentro
 * de una empresa proveedora y quien la esta trabajando.
 */
@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {}

  /** Solicitudes visibles para la empresa: publicas + privadas donde fue invitada. */
  /** Nombre de la empresa (cambia muy poco): cache corto para no ir a la base en cada bandeja. */
  private readonly companyNames = new Map<string, { name: string | null; expiresAt: number }>();

  private async companyName(companyId: string) {
    const cached = this.companyNames.get(companyId);
    if (cached && cached.expiresAt > Date.now()) return cached.name;
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { name: true },
    });
    const name = company?.name ?? null;
    this.companyNames.set(companyId, { name, expiresAt: Date.now() + 60_000 });
    return name;
  }

  private async buildVisibleRequestsWhere(supplierCompanyId: string): Promise<Prisma.RequestWhereInput> {
    const company = { name: await this.companyName(supplierCompanyId) };

    return {
      status: { in: OPEN_REQUEST_STATUSES },
      OR: [
        { privateRequest: false },
        // Destinatario explícito por ID (autoritativo).
        { privateRequest: true, targetSuppliers: { some: { supplierCompanyId } } },
        // Fallback legacy: solicitudes viejas sin fila de destinatario, por
        // nombre exacto de la empresa en la lista separada por "|".
        ...(company?.name
          ? [
              {
                privateRequest: true,
                targetSuppliers: { none: {} },
                preferredSupplierName: {
                  contains: company.name,
                  mode: 'insensitive' as const,
                },
              },
            ]
          : []),
        // Una solicitud ya cerrada para otros puede seguir siendo visible si
        // esta empresa ya la tenia en su bandeja.
        { assignments: { some: { supplierCompanyId } } },
      ],
    };
  }

  /** Bandeja comercial de la empresa (gerente ve todo, vendedor solo lo suyo). */
  async inbox(user: AuthUser, query: InboxQueryDto, activeCompanyId?: string) {
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    const visibleWhere = await this.buildVisibleRequestsWhere(workspace.companyId);

    // Solo las visibles que todavia no tienen fila en la bandeja (una sola
    // consulta en vez de traer todas y despues buscar las existentes).
    const missingRequests = await this.prisma.request.findMany({
      where: {
        AND: [visibleWhere, { assignments: { none: { supplierCompanyId: workspace.companyId } } }],
      },
      select: { id: true },
    });
    if (missingRequests.length > 0) {
      await this.prisma.requestAssignment.createMany({
        data: missingRequests.map((request) => ({
          requestId: request.id,
          supplierCompanyId: workspace.companyId,
          status: OpportunityStatus.NEW,
        })),
        skipDuplicates: true,
      });
    }

    const assignments = await this.prisma.requestAssignment.findMany({
      where: {
        supplierCompanyId: workspace.companyId,
        // El vendedor solo ve su propia cartera.
        ...(workspace.isManager ? {} : { sellerUserId: user.userId }),
        ...(query.sellerUserId && workspace.isManager
          ? { sellerUserId: query.sellerUserId }
          : {}),
        ...(query.status ? { status: query.status } : {}),
        request: {
          ...(query.privateOnly ? { privateRequest: true } : {}),
          ...(query.search?.trim()
            ? {
                OR: [
                  { title: { contains: query.search.trim(), mode: 'insensitive' as const } },
                  { productName: { contains: query.search.trim(), mode: 'insensitive' as const } },
                  { description: { contains: query.search.trim(), mode: 'insensitive' as const } },
                  { category: { contains: query.search.trim(), mode: 'insensitive' as const } },
                  {
                    buyerCompany: {
                      name: { contains: query.search.trim(), mode: 'insensitive' as const },
                    },
                  },
                ],
              }
            : {}),
        },
      },
      include: {
        request: {
          include: {
            buyerCompany: true,
            quotes: {
              where: { supplierCompanyId: workspace.companyId },
              orderBy: { createdAt: 'desc' },
            },
          },
        },
        seller: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
      orderBy: [{ request: { updatedAt: 'desc' } }],
    });

    return assignments.map((assignment) => this.serializeAssignment(assignment));
  }

  /** Una oportunidad concreta, con permisos ya aplicados. */
  async findOne(user: AuthUser, requestId: string, activeCompanyId?: string) {
    const workspace = resolveSupplierWorkspace(user, activeCompanyId);
    const assignment = await this.getAssignmentOrCreate(workspace, requestId);

    if (!workspace.isManager && assignment.sellerUserId !== user.userId) {
      throw new ForbiddenException('Esta solicitud esta asignada a otro vendedor.');
    }

    return this.serializeAssignment(assignment);
  }

  private async getAssignmentOrCreate(workspace: Workspace, requestId: string) {
    const request = await this.prisma.request.findUnique({
      where: { id: requestId },
      select: { id: true, status: true, privateRequest: true, preferredSupplierName: true },
    });

    if (!request) {
      throw new NotFoundException('Solicitud no encontrada.');
    }

    const existing = await this.prisma.requestAssignment.findUnique({
      where: {
        requestId_supplierCompanyId: {
          requestId,
          supplierCompanyId: workspace.companyId,
        },
      },
      include: this.assignmentInclude(workspace.companyId),
    });

    // Si ya tiene la oportunidad en su bandeja, sigue siendo visible aunque la
    // solicitud ya se haya cerrado o adjudicado a otro.
    if (existing) {
      return existing;
    }

    // Nunca materializar una oportunidad para una solicitud que esta empresa no
    // tiene permitido ver: evita enumerar IDs y leer/ensuciar con RFQ privadas
    // ajenas (IDOR). La visibilidad se evalua solo al crear la fila.
    const isOpen = (OPEN_REQUEST_STATUSES as readonly RequestStatus[]).includes(request.status);
    let visible = isOpen && !request.privateRequest;

    if (isOpen && request.privateRequest) {
      // Destinatario explícito por ID (autoritativo).
      const target = await this.prisma.requestTargetSupplier.findUnique({
        where: {
          requestId_supplierCompanyId: { requestId, supplierCompanyId: workspace.companyId },
        },
        select: { id: true },
      });
      if (target) {
        visible = true;
      } else {
        // Fallback legacy: solo si la solicitud no tiene destinatarios por ID,
        // se admite el match exacto por nombre.
        const targetCount = await this.prisma.requestTargetSupplier.count({ where: { requestId } });
        if (targetCount === 0) {
          const company = await this.prisma.company.findUnique({
            where: { id: workspace.companyId },
            select: { name: true },
          });
          visible = this.matchesPreferredSupplier(request.preferredSupplierName, company?.name ?? null);
        }
      }
    }

    if (!visible) {
      throw new ForbiddenException('No tenes acceso a esta solicitud.');
    }

    return this.prisma.requestAssignment.create({
      data: {
        requestId,
        supplierCompanyId: workspace.companyId,
        status: OpportunityStatus.NEW,
      },
      include: this.assignmentInclude(workspace.companyId),
    });
  }

  /** Match EXACTO (no substring) contra la lista de invitados separada por "|". */
  private matchesPreferredSupplier(
    preferredSupplierName: string | null | undefined,
    companyName: string | null,
  ) {
    if (!preferredSupplierName || !companyName) {
      return false;
    }
    return preferredSupplierName
      .split('|')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
      .includes(companyName.trim().toLowerCase());
  }

  private assignmentInclude(supplierCompanyId: string) {
    return {
      request: {
        include: {
          buyerCompany: true,
          quotes: {
            where: { supplierCompanyId },
            orderBy: { createdAt: 'desc' as const },
          },
        },
      },
      seller: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
    };
  }

  /** Asignar o reasignar la solicitud a un vendedor (solo gerente). */
  async assign(
    user: AuthUser,
    requestId: string,
    dto: AssignRequestDto,
    activeCompanyId?: string,
  ) {
    const workspace = assertManager(resolveSupplierWorkspace(user, activeCompanyId));
    const current = await this.getAssignmentOrCreate(workspace, requestId);
    const sellerUserId = dto.sellerUserId?.trim() || null;

    if (sellerUserId) {
      const membership = await this.prisma.membership.findFirst({
        where: {
          userId: sellerUserId,
          companyId: workspace.companyId,
          role: { in: [MembershipRole.SELLER, MembershipRole.SUPPLIER, MembershipRole.ADMIN] },
        },
        select: { id: true, user: { select: { status: true } } },
      });

      if (!membership) {
        throw new BadRequestException('El vendedor no pertenece a esta empresa.');
      }

      if (membership.user.status !== UserStatus.ACTIVE) {
        throw new BadRequestException(
          'Ese vendedor todavia esta pendiente de aprobacion en tu equipo.',
        );
      }
    }

    const isReassignment = Boolean(current.sellerUserId) && current.sellerUserId !== sellerUserId;
    const nextStatus = this.resolveStatusAfterAssignment(current.status, sellerUserId);

    const assignment = await this.prisma.requestAssignment.update({
      where: { id: current.id },
      data: {
        sellerUserId,
        status: nextStatus,
        assignedAt: sellerUserId ? new Date() : null,
        assignedByUserId: sellerUserId ? user.userId : null,
        notes: dto.notes?.trim() || current.notes,
      },
      include: this.assignmentInclude(workspace.companyId),
    });

    if (sellerUserId && sellerUserId !== user.userId) {
      const productName = assignment.request.productName ?? assignment.request.title;
      await this.notificationsService.createForCompany({
        companyId: workspace.companyId,
        userIds: [sellerUserId],
        type: isReassignment
          ? NotificationType.REQUEST_REASSIGNED
          : NotificationType.REQUEST_ASSIGNED,
        title: isReassignment
          ? 'Te reasignaron una oportunidad'
          : 'Te asignaron una nueva oportunidad',
        detail: `${productName} - Comprador: ${assignment.request.buyerCompany?.name ?? 'Sin informar'}`,
        href: `/dashboard/proveedor/solicitudes/${requestId}`,
        metadata: {
          requestId,
          assignmentId: assignment.id,
          supplierCompanyId: workspace.companyId,
        },
      });
    }

    return this.serializeAssignment(assignment);
  }

  private resolveStatusAfterAssignment(current: OpportunityStatus, sellerUserId: string | null) {
    // Los estados avanzados (cotizada, negociando, ganada, perdida) no se pisan
    // al reasignar: la oportunidad sigue donde estaba en el pipeline.
    const earlyStages: OpportunityStatus[] = [
      OpportunityStatus.NEW,
      OpportunityStatus.UNASSIGNED,
      OpportunityStatus.ASSIGNED,
    ];

    if (!earlyStages.includes(current)) {
      return current;
    }

    return sellerUserId ? OpportunityStatus.ASSIGNED : OpportunityStatus.UNASSIGNED;
  }

  /** Marca la oportunidad como "en respuesta" cuando el vendedor la trabaja. */
  async markInResponse(supplierCompanyId: string, requestId: string, sellerUserId?: string) {
    const assignment = await this.prisma.requestAssignment.findUnique({
      where: {
        requestId_supplierCompanyId: { requestId, supplierCompanyId },
      },
      select: { id: true, status: true },
    });

    if (!assignment) {
      return;
    }

    const upgradable: OpportunityStatus[] = [
      OpportunityStatus.NEW,
      OpportunityStatus.UNASSIGNED,
      OpportunityStatus.ASSIGNED,
    ];

    if (!upgradable.includes(assignment.status)) {
      return;
    }

    await this.prisma.requestAssignment.update({
      where: { id: assignment.id },
      data: {
        status: OpportunityStatus.IN_RESPONSE,
        ...(sellerUserId ? { lastSellerViewAt: new Date() } : {}),
      },
    });
  }

  /**
   * Sincroniza el pipeline con el resto del sistema.
   * Se llama cuando se envia una cotizacion o cuando el comprador adjudica.
   */
  async syncStatusFromQuote(
    supplierCompanyId: string,
    requestId: string,
    quoteStatus: QuoteStatus,
    sellerUserId?: string,
  ) {
    const status =
      quoteStatus === QuoteStatus.AWARDED
        ? OpportunityStatus.WON
        : quoteStatus === QuoteStatus.REJECTED
          ? OpportunityStatus.LOST
          : OpportunityStatus.QUOTED;

    await this.prisma.requestAssignment.upsert({
      where: {
        requestId_supplierCompanyId: { requestId, supplierCompanyId },
      },
      create: {
        requestId,
        supplierCompanyId,
        status,
        sellerUserId: sellerUserId ?? null,
        assignedAt: sellerUserId ? new Date() : null,
      },
      update: {
        status,
        // Si nadie la tenia asignada, queda a nombre de quien la cotizo.
        ...(sellerUserId ? { sellerUserId } : {}),
      },
    });
  }

  /** Marca todas las oportunidades de una solicitud segun el resultado final. */
  async syncStatusesAfterAward(requestId: string, awardedSupplierCompanyId: string) {
    await this.prisma.$transaction([
      this.prisma.requestAssignment.updateMany({
        where: { requestId, supplierCompanyId: awardedSupplierCompanyId },
        data: { status: OpportunityStatus.WON },
      }),
      this.prisma.requestAssignment.updateMany({
        where: {
          requestId,
          supplierCompanyId: { not: awardedSupplierCompanyId },
          status: { notIn: [OpportunityStatus.WON] },
        },
        data: { status: OpportunityStatus.LOST },
      }),
    ]);
  }

  private serializeAssignment(
    assignment: Prisma.RequestAssignmentGetPayload<{
      include: {
        request: { include: { buyerCompany: true; quotes: true } };
        seller: { select: { id: true; firstName: true; lastName: true; email: true } };
      };
    }>,
  ) {
    const quote = assignment.request.quotes?.[0] ?? null;

    return {
      id: assignment.id,
      requestId: assignment.requestId,
      supplierCompanyId: assignment.supplierCompanyId,
      status: assignment.status,
      notes: assignment.notes,
      assignedAt: assignment.assignedAt,
      lastSellerViewAt: assignment.lastSellerViewAt,
      createdAt: assignment.createdAt,
      updatedAt: assignment.updatedAt,
      seller: assignment.seller
        ? {
            id: assignment.seller.id,
            name: `${assignment.seller.firstName} ${assignment.seller.lastName}`.trim(),
            email: assignment.seller.email,
          }
        : null,
      request: assignment.request,
      quote,
    };
  }
}
