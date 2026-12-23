import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CompanyType, QuoteStatus } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user.interface';
import {
  assertManager,
  resolveBuyerWorkspace,
  resolveSupplierWorkspace,
  resolveWorkspace,
  type WorkspaceSide,
} from '../common/workspace.util';
import { LocationsService } from '../locations/locations.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  RateSupplierDto,
  ReferencePriceDto,
  UpdateCompanyDocumentDataDto,
  UpdateCompanyLocationDto,
} from './dto/supplier-data.dto';
import { cuitDigits, formatCuit, isValidCuit } from '../arca/cuit';

const MAX_REFERENCE_PRICES = 200;

/** Lo que sale en el encabezado de los documentos PDF. */
const DOCUMENT_DATA_SELECT = {
  id: true,
  name: true,
  legalName: true,
  taxId: true,
  taxCondition: true,
  taxVerifiedAt: true,
  address: true,
  city: true,
  province: true,
  logoUrl: true,
} as const;

const LOCATION_SELECT = {
  id: true,
  city: true,
  province: true,
  localityId: true,
  latitude: true,
  longitude: true,
} as const;

/**
 * Datos que usa el asistente para recomendar proveedores: ubicacion de cada
 * empresa, precios de referencia que carga el vendedor y calificaciones que
 * dejan los compradores.
 */
@Injectable()
export class SupplierDataService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: LocationsService,
  ) {}

  // ---------------------------------------------------------------- Ubicacion

  async getLocation(
    user: AuthUser,
    side: WorkspaceSide,
    activeCompanyId?: string,
  ) {
    const { companyId } = resolveWorkspace(user, side, activeCompanyId);
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: LOCATION_SELECT,
    });
    if (!company) throw new NotFoundException('No encontramos tu empresa.');
    return company;
  }

  async setLocation(
    user: AuthUser,
    side: WorkspaceSide,
    dto: UpdateCompanyLocationDto,
    activeCompanyId?: string,
  ) {
    const { companyId } = resolveWorkspace(user, side, activeCompanyId);
    const locality = this.locations.findById(dto.localityId);
    if (!locality) throw new BadRequestException('Esa localidad no existe.');
    return this.prisma.company.update({
      where: { id: companyId },
      data: {
        city: locality.name,
        province: locality.province,
        localityId: locality.id,
        latitude: locality.latitude,
        longitude: locality.longitude,
      },
      select: LOCATION_SELECT,
    });
  }

  // ------------------------------------------- Datos para los documentos PDF

  async getDocumentData(
    user: AuthUser,
    side: WorkspaceSide,
    activeCompanyId?: string,
  ) {
    const { companyId } = resolveWorkspace(user, side, activeCompanyId);
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: DOCUMENT_DATA_SELECT,
    });
    if (!company) throw new NotFoundException('No encontramos tu empresa.');
    return company;
  }

  /** Del lado proveedor solo el gerente; un vendedor no cambia la razon social. */
  async updateDocumentData(
    user: AuthUser,
    side: WorkspaceSide,
    dto: UpdateCompanyDocumentDataDto,
    activeCompanyId?: string,
  ) {
    const workspace = resolveWorkspace(user, side, activeCompanyId);
    if (side === 'supplier') assertManager(workspace);
    const text = (value: string) => (value.trim() ? value.trim() : null);
    const data: Record<string, string | Date | null> = {};
    for (const key of [
      'legalName',
      'taxId',
      'taxCondition',
      'address',
    ] as const) {
      const value = dto[key];
      if (value !== undefined) data[key] = text(value);
    }
    if (data.taxId !== undefined) {
      const current = await this.prisma.company.findUnique({
        where: { id: workspace.companyId },
        select: { taxId: true, country: true },
      });
      const next = typeof data.taxId === 'string' ? data.taxId : null;
      if (next && current?.country === 'AR' && !isValidCuit(next)) {
        throw new BadRequestException(
          'El CUIT no es válido. Revisá los 11 números.',
        );
      }
      if (next) data.taxId = formatCuit(next);
      // Cambiar el CUIT a mano deja la empresa sin verificar.
      if (cuitDigits(next) !== cuitDigits(current?.taxId)) {
        data.taxVerifiedAt = null;
      }
    }
    return this.prisma.company.update({
      where: { id: workspace.companyId },
      data,
      select: DOCUMENT_DATA_SELECT,
    });
  }

  // ------------------------------------------------------ Precios de referencia

  async listReferencePrices(user: AuthUser, activeCompanyId?: string) {
    const { companyId } = resolveSupplierWorkspace(user, activeCompanyId);
    return this.prisma.supplierReferencePrice.findMany({
      where: { companyId },
      orderBy: [{ category: 'asc' }, { productName: 'asc' }],
    });
  }

  async createReferencePrice(
    user: AuthUser,
    dto: ReferencePriceDto,
    activeCompanyId?: string,
  ) {
    const { companyId } = resolveSupplierWorkspace(user, activeCompanyId);
    const count = await this.prisma.supplierReferencePrice.count({
      where: { companyId },
    });
    if (count >= MAX_REFERENCE_PRICES) {
      throw new BadRequestException(
        `Podes cargar hasta ${MAX_REFERENCE_PRICES} precios.`,
      );
    }
    return this.prisma.supplierReferencePrice.create({
      data: { companyId, ...referencePriceData(dto) },
    });
  }

  async updateReferencePrice(
    user: AuthUser,
    id: string,
    dto: ReferencePriceDto,
    activeCompanyId?: string,
  ) {
    const { companyId } = resolveSupplierWorkspace(user, activeCompanyId);
    await this.ownedPrice(id, companyId);
    return this.prisma.supplierReferencePrice.update({
      where: { id },
      data: referencePriceData(dto),
    });
  }

  async deleteReferencePrice(
    user: AuthUser,
    id: string,
    activeCompanyId?: string,
  ) {
    const { companyId } = resolveSupplierWorkspace(user, activeCompanyId);
    await this.ownedPrice(id, companyId);
    await this.prisma.supplierReferencePrice.delete({ where: { id } });
    return { ok: true };
  }

  private async ownedPrice(id: string, companyId: string) {
    const price = await this.prisma.supplierReferencePrice.findUnique({
      where: { id },
      select: { companyId: true },
    });
    if (!price || price.companyId !== companyId)
      throw new NotFoundException('No encontramos ese precio.');
  }

  // ------------------------------------------------------------ Calificaciones

  /** Lo que ve el comprador: promedio, su propia calificacion y si puede calificar. */
  async ratingForBuyer(
    user: AuthUser,
    supplierCompanyId: string,
    activeCompanyId?: string,
  ) {
    const { companyId: buyerCompanyId } = resolveBuyerWorkspace(
      user,
      activeCompanyId,
    );
    const [summary, mine, canRate] = await Promise.all([
      this.ratingSummary(supplierCompanyId),
      this.prisma.supplierRating.findUnique({
        where: {
          supplierCompanyId_userId: { supplierCompanyId, userId: user.userId },
        },
        select: { score: true, comment: true, updatedAt: true },
      }),
      this.hasTalked(buyerCompanyId, supplierCompanyId),
    ]);
    return { ...summary, mine, canRate };
  }

  /**
   * Califica (o actualiza su calificacion). Solo si la empresa del comprador ya
   * hablo con la proveedora: evita calificaciones de quien nunca la contacto.
   */
  async rateSupplier(
    user: AuthUser,
    supplierCompanyId: string,
    dto: RateSupplierDto,
    activeCompanyId?: string,
  ) {
    const { companyId: buyerCompanyId } = resolveBuyerWorkspace(
      user,
      activeCompanyId,
    );
    if (buyerCompanyId === supplierCompanyId) {
      throw new BadRequestException('No podes calificar a tu propia empresa.');
    }
    const supplier = await this.prisma.company.findUnique({
      where: { id: supplierCompanyId },
      select: { type: true },
    });
    if (
      !supplier ||
      (supplier.type !== CompanyType.SUPPLIER &&
        supplier.type !== CompanyType.HYBRID)
    ) {
      throw new NotFoundException('No encontramos esa empresa proveedora.');
    }
    if (!(await this.hasTalked(buyerCompanyId, supplierCompanyId))) {
      throw new ForbiddenException(
        'Podes calificar a un proveedor despues de hablar con el o de comprarle.',
      );
    }
    const author = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { firstName: true, lastName: true },
    });
    const authorName = author
      ? `${author.firstName} ${author.lastName.charAt(0)}.`.trim()
      : 'Comprador';
    const comment = dto.comment?.trim() ? dto.comment.trim() : null;

    await this.prisma.supplierRating.upsert({
      where: {
        supplierCompanyId_userId: { supplierCompanyId, userId: user.userId },
      },
      create: {
        supplierCompanyId,
        buyerCompanyId,
        userId: user.userId,
        authorName,
        score: dto.score,
        comment,
      },
      update: { buyerCompanyId, authorName, score: dto.score, comment },
    });
    return this.ratingForBuyer(user, supplierCompanyId, activeCompanyId);
  }

  /** Lo que ve la proveedora: todas sus calificaciones. */
  async receivedRatings(user: AuthUser, activeCompanyId?: string) {
    const { companyId } = resolveSupplierWorkspace(user, activeCompanyId);
    const [summary, ratings] = await Promise.all([
      this.ratingSummary(companyId),
      this.prisma.supplierRating.findMany({
        where: { supplierCompanyId: companyId },
        orderBy: { updatedAt: 'desc' },
        take: 200,
        select: {
          id: true,
          score: true,
          comment: true,
          authorName: true,
          updatedAt: true,
        },
      }),
    ]);
    const distribution = [5, 4, 3, 2, 1].map((score) => ({
      score,
      count: ratings.filter((r) => r.score === score).length,
    }));
    return { ...summary, distribution, ratings };
  }

  async ratingSummary(supplierCompanyId: string) {
    const aggregate = await this.prisma.supplierRating.aggregate({
      where: { supplierCompanyId },
      _avg: { score: true },
      _count: { _all: true },
    });
    return {
      average: aggregate._avg.score
        ? Math.round(aggregate._avg.score * 10) / 10
        : null,
      count: aggregate._count._all,
    };
  }

  /** Hablo con la proveedora por el chat o le compro (cotizacion aceptada). */
  private async hasTalked(buyerCompanyId: string, supplierCompanyId: string) {
    const [conversation, purchase] = await Promise.all([
      this.prisma.conversation.findFirst({
        where: { buyerCompanyId, supplierCompanyId, messages: { some: {} } },
        select: { id: true },
      }),
      this.prisma.quote.findFirst({
        where: {
          supplierCompanyId,
          status: QuoteStatus.AWARDED,
          request: { buyerCompanyId },
        },
        select: { id: true },
      }),
    ]);
    return Boolean(conversation || purchase);
  }
}

function referencePriceData(dto: ReferencePriceDto) {
  return {
    category: dto.category.trim(),
    productName: dto.productName.trim(),
    unitPrice: dto.unitPrice,
    currency: dto.currency ?? 'ARS',
    unit: dto.unit?.trim() || 'unidad',
    minQuantity: dto.minQuantity ?? null,
    notes: dto.notes?.trim() ? dto.notes.trim() : null,
  };
}
