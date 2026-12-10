import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.interface';
import { ActiveCompanyId } from '../auth/decorators/active-company.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  FeeRatesQueryDto,
  OperationsQueryDto,
  UpdateFeeSettingsDto,
} from './dto/monetization.dto';
import { MonetizationService } from './monetization.service';

@UseGuards(JwtAuthGuard)
@Controller('billing')
export class MonetizationController {
  constructor(private readonly monetization: MonetizationService) {}

  /** Comisiones que se sumarían hoy a la cotización (desglose del formulario). */
  @Get('fee-rates')
  feeRates(
    @CurrentUser() user: AuthUser,
    @Query() query: FeeRatesQueryDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.monetization.feeRatesForQuote(user, query, activeCompanyId);
  }

  /** Lo pendiente de pagar a ATAR (numerito de Facturacion y cargos en curso). */
  @Get('me/summary')
  billingSummary(@CurrentUser() user: AuthUser, @ActiveCompanyId() activeCompanyId?: string) {
    return this.monetization.billingSummary(user, activeCompanyId);
  }

  @Get('seller-commissions')
  sellerCommissions(@CurrentUser() user: AuthUser, @ActiveCompanyId() activeCompanyId?: string) {
    return this.monetization.listSellerCommissions(user, activeCompanyId);
  }

  @Post('seller-commissions/:id/paid')
  markPaid(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.monetization.markSellerCommissionPaid(user, id, activeCompanyId);
  }

  @Get('admin/operations')
  operations(@CurrentUser() user: AuthUser, @Query() query: OperationsQueryDto) {
    return this.monetization.operations(user, query);
  }

  @Get('admin/fee-settings')
  feeSettings(@CurrentUser() user: AuthUser) {
    return this.monetization.getFeeSettings(user);
  }

  @Patch('admin/fee-settings')
  updateFeeSettings(@CurrentUser() user: AuthUser, @Body() dto: UpdateFeeSettingsDto) {
    return this.monetization.updateFeeSettings(user, dto.sellerCommissionPercent);
  }
}
