import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.interface';
import { ActiveCompanyId } from '../auth/decorators/active-company.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ArcaService } from './arca.service';
import { CompanyTaxService } from './company-tax.service';
import { VerifyCompanyTaxDto } from './dto/verify-company-tax.dto';

/** Verificación de empresas con ARCA (CUIT → razón social, domicilio, IVA). */
@UseGuards(JwtAuthGuard)
@Controller('arca')
export class ArcaController {
  constructor(
    private readonly arca: ArcaService,
    private readonly companyTax: CompanyTaxService,
  ) {}

  /** ¿Está configurada la conexión con ARCA? (si no, solo se valida el número). */
  @Get('status')
  status() {
    return { configured: this.arca.isConfigured() };
  }

  /** Datos fiscales de un CUIT, para autocompletar sin guardar. */
  @Get('cuit/:taxId')
  lookup(@Param('taxId') taxId: string) {
    return this.arca.lookup(taxId);
  }

  /** Verifica el CUIT de la empresa activa y guarda los datos de ARCA. */
  @Post('verify-company')
  verifyCompany(
    @CurrentUser() user: AuthUser,
    @Body() dto: VerifyCompanyTaxDto,
    @Query('side') side?: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.companyTax.verify(
      user,
      side === 'buyer' ? 'buyer' : 'supplier',
      dto.taxId,
      activeCompanyId,
    );
  }
}
