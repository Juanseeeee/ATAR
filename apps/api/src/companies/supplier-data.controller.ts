import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.interface';
import { ActiveCompanyId } from '../auth/decorators/active-company.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { WorkspaceSide } from '../common/workspace.util';
import {
  RateSupplierDto,
  ReferencePriceDto,
  UpdateCompanyDocumentDataDto,
  UpdateCompanyLocationDto,
} from './dto/supplier-data.dto';
import { SupplierDataService } from './supplier-data.service';

function side(value?: string): WorkspaceSide {
  return value === 'supplier' ? 'supplier' : 'buyer';
}

/** Ubicacion, precios de referencia y calificaciones (ver SupplierDataService). */
@UseGuards(JwtAuthGuard)
@Controller('companies')
export class SupplierDataController {
  constructor(private readonly data: SupplierDataService) {}

  /** `?side=buyer|supplier`: de que lado esta la empresa activa. */
  @Get('location')
  getLocation(
    @CurrentUser() user: AuthUser,
    @Query('side') sideParam?: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.data.getLocation(user, side(sideParam), activeCompanyId);
  }

  @Put('location')
  setLocation(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateCompanyLocationDto,
    @Query('side') sideParam?: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.data.setLocation(user, side(sideParam), dto, activeCompanyId);
  }

  /** Datos fiscales y de contacto para los PDF. `?side=buyer|supplier`. */
  @Get('document-data')
  getDocumentData(
    @CurrentUser() user: AuthUser,
    @Query('side') sideParam?: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.data.getDocumentData(user, side(sideParam), activeCompanyId);
  }

  @Put('document-data')
  updateDocumentData(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateCompanyDocumentDataDto,
    @Query('side') sideParam?: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.data.updateDocumentData(
      user,
      side(sideParam),
      dto,
      activeCompanyId,
    );
  }

  @Get('reference-prices')
  listReferencePrices(
    @CurrentUser() user: AuthUser,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.data.listReferencePrices(user, activeCompanyId);
  }

  @Post('reference-prices')
  createReferencePrice(
    @CurrentUser() user: AuthUser,
    @Body() dto: ReferencePriceDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.data.createReferencePrice(user, dto, activeCompanyId);
  }

  @Put('reference-prices/:id')
  updateReferencePrice(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ReferencePriceDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.data.updateReferencePrice(user, id, dto, activeCompanyId);
  }

  @Delete('reference-prices/:id')
  deleteReferencePrice(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.data.deleteReferencePrice(user, id, activeCompanyId);
  }

  /** Calificaciones que recibio la proveedora activa. */
  @Get('ratings')
  receivedRatings(
    @CurrentUser() user: AuthUser,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.data.receivedRatings(user, activeCompanyId);
  }

  @Get(':supplierCompanyId/rating')
  ratingForBuyer(
    @CurrentUser() user: AuthUser,
    @Param('supplierCompanyId') supplierCompanyId: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.data.ratingForBuyer(user, supplierCompanyId, activeCompanyId);
  }

  @Put(':supplierCompanyId/rating')
  rateSupplier(
    @CurrentUser() user: AuthUser,
    @Param('supplierCompanyId') supplierCompanyId: string,
    @Body() dto: RateSupplierDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.data.rateSupplier(
      user,
      supplierCompanyId,
      dto,
      activeCompanyId,
    );
  }
}
