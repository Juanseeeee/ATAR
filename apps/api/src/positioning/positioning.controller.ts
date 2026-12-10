import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.interface';
import { ActiveCompanyId } from '../auth/decorators/active-company.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  SubscribePositioningDto,
  SuggestPositioningDto,
  UpdatePositioningPlanDto,
} from './dto/positioning.dto';
import { PositioningService } from './positioning.service';

@UseGuards(JwtAuthGuard)
@Controller('positioning')
export class PositioningController {
  constructor(private readonly positioning: PositioningService) {}

  /** Planes y el plan actual de la empresa. */
  @Get()
  overview(@CurrentUser() user: AuthUser, @ActiveCompanyId() activeCompanyId?: string) {
    return this.positioning.overview(user, activeCompanyId);
  }

  @Post('subscribe')
  subscribe(
    @CurrentUser() user: AuthUser,
    @Body() dto: SubscribePositioningDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.positioning.subscribe(user, dto.planId, activeCompanyId);
  }

  @Post('cancel')
  cancel(@CurrentUser() user: AuthUser, @ActiveCompanyId() activeCompanyId?: string) {
    return this.positioning.cancel(user, activeCompanyId);
  }

  /** El vendedor le avisa a su empresa que conviene posicionarse. */
  @Post('suggest')
  suggest(
    @CurrentUser() user: AuthUser,
    @Body() dto: SuggestPositioningDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.positioning.suggestToCompany(user, dto.planId, activeCompanyId);
  }

  // ---- Panel de ATAR ----

  @Get('admin')
  adminOverview(@CurrentUser() user: AuthUser) {
    return this.positioning.adminOverview(user);
  }

  @Patch('admin/plans/:id')
  updatePlan(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdatePositioningPlanDto,
  ) {
    return this.positioning.updatePlan(user, id, dto);
  }
}
