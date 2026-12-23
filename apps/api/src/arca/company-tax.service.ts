import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.interface';
import {
  assertManager,
  resolveWorkspace,
  type WorkspaceSide,
} from '../common/workspace.util';
import { PrismaService } from '../prisma/prisma.service';
import { ArcaService, type ArcaPerson } from './arca.service';
import { cuitDigits, isValidCuit } from './cuit';

const COMPANY_TAX_SELECT = {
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

/** "Av. Siempre Viva 742, Rosario, Santa Fe (2000)" */
export function fiscalAddress(person: ArcaPerson) {
  const place = [person.city, person.province]
    .filter(Boolean)
    .filter((part, index, list) => list.indexOf(part) === index)
    .join(', ');
  const text = [person.address, place].filter(Boolean).join(', ');
  return text
    ? `${text}${person.postalCode ? ` (${person.postalCode})` : ''}`
    : null;
}

/**
 * Datos fiscales de la empresa confirmados con ARCA: razón social, CUIT,
 * condición de IVA y domicilio fiscal salen de ARCA y la empresa queda
 * marcada como verificada.
 */
@Injectable()
export class CompanyTaxService {
  private readonly logger = new Logger(CompanyTaxService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly arca: ArcaService,
  ) {}

  async verify(
    user: AuthUser,
    side: WorkspaceSide,
    taxId: string | undefined,
    activeCompanyId?: string,
  ) {
    const workspace = resolveWorkspace(user, side, activeCompanyId);
    if (side === 'supplier') assertManager(workspace);
    const company = await this.prisma.company.findUnique({
      where: { id: workspace.companyId },
      select: { taxId: true },
    });
    const target = taxId?.trim() || company?.taxId || '';
    if (!cuitDigits(target)) {
      throw new BadRequestException('Cargá el CUIT de la empresa.');
    }
    const person = await this.arca.lookup(target);
    const updated = await this.prisma.company.update({
      where: { id: workspace.companyId },
      data: {
        taxId: person.taxId,
        legalName: person.legalName,
        taxCondition: person.taxCondition,
        address: fiscalAddress(person),
        taxVerifiedAt: new Date(),
      },
      select: COMPANY_TAX_SELECT,
    });
    return { company: updated, person };
  }

  /**
   * Al registrarse: si cargó un CUIT válido y ARCA está configurada, completa
   * los datos fiscales. Si ARCA no responde, la cuenta se crea igual.
   */
  async verifyOnRegister(companyId: string, taxId: string | undefined) {
    if (!taxId || !isValidCuit(taxId) || !this.arca.isConfigured()) return;
    try {
      const person = await this.arca.lookup(taxId);
      await this.prisma.company.update({
        where: { id: companyId },
        data: {
          taxId: person.taxId,
          legalName: person.legalName,
          taxCondition: person.taxCondition,
          address: fiscalAddress(person),
          taxVerifiedAt: new Date(),
        },
      });
    } catch (error) {
      this.logger.warn(
        `Verificación con ARCA al registrarse: ${String(error)}`,
      );
    }
  }
}
