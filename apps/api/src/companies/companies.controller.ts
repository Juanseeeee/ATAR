import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.interface';
import { ActiveCompanyId } from '../auth/decorators/active-company.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CompaniesService } from './companies.service';
import { CreateCustomerNoteDto } from './dto/create-customer-note.dto';
import { CreateSellerDto } from './dto/create-seller.dto';
import { SellerInvitationsService } from './seller-invitations.service';
import { UpdateSupplierProfileDto } from './dto/update-supplier-profile.dto';

@UseGuards(JwtAuthGuard)
@Controller('companies')
export class CompaniesController {
  constructor(
    private readonly companiesService: CompaniesService,
    private readonly sellerInvitations: SellerInvitationsService,
  ) {}

  /** Empresas en las que trabaja el usuario (selector "Trabajando como"). */
  @Get('workspaces')
  listWorkspaces(@CurrentUser() user: AuthUser) {
    return this.companiesService.listWorkspaces(user);
  }

  /** Ficha publica de la empresa activa (la que ven los compradores). */
  @Get('profile')
  supplierProfile(@CurrentUser() user: AuthUser, @ActiveCompanyId() activeCompanyId?: string) {
    return this.companiesService.supplierProfile(user, activeCompanyId);
  }

  @Put('profile')
  updateSupplierProfile(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateSupplierProfileDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.companiesService.updateSupplierProfile(user, dto, activeCompanyId);
  }

  @Get('team')
  team(@CurrentUser() user: AuthUser, @ActiveCompanyId() activeCompanyId?: string) {
    return this.companiesService.team(user, activeCompanyId);
  }

  @Get('metrics')
  metrics(@CurrentUser() user: AuthUser, @ActiveCompanyId() activeCompanyId?: string) {
    return this.companiesService.metrics(user, activeCompanyId);
  }

  /** Total general + desglose por empresa (filtro de stats multiempresa). */
  @Get('metrics/overview')
  metricsOverview(@CurrentUser() user: AuthUser) {
    return this.companiesService.metricsOverview(user);
  }

  /** El dueño da de alta a un vendedor con su email (link para elegir contraseña). */
  @Post('team/sellers')
  createSeller(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateSellerDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.sellerInvitations.createSeller(user, dto, activeCompanyId);
  }

  /** Genera un link de alta nuevo para un vendedor que todavia no entro. */
  @Post('team/:userId/invitation')
  resendInvitation(
    @CurrentUser() user: AuthUser,
    @Param('userId') memberUserId: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.sellerInvitations.resendInvitation(user, memberUserId, activeCompanyId);
  }

  @Post('team/:userId/approve')
  approveTeamMember(
    @CurrentUser() user: AuthUser,
    @Param('userId') memberUserId: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.companiesService.approveTeamMember(user, memberUserId, activeCompanyId);
  }

  @Delete('team/:userId')
  removeTeamMember(
    @CurrentUser() user: AuthUser,
    @Param('userId') memberUserId: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.companiesService.removeTeamMember(user, memberUserId, activeCompanyId);
  }

  @Get('customers')
  customers(@CurrentUser() user: AuthUser, @ActiveCompanyId() activeCompanyId?: string) {
    return this.companiesService.customers(user, activeCompanyId);
  }

  @Get('opportunities')
  opportunities(@CurrentUser() user: AuthUser, @ActiveCompanyId() activeCompanyId?: string) {
    return this.companiesService.opportunities(user, activeCompanyId);
  }

  /** Anotaciones internas del equipo sobre un cliente. */
  @Get('customers/:buyerCompanyId/notes')
  customerNotes(
    @CurrentUser() user: AuthUser,
    @Param('buyerCompanyId') buyerCompanyId: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.companiesService.customerNotes(user, buyerCompanyId, activeCompanyId);
  }

  @Post('customers/:buyerCompanyId/notes')
  addCustomerNote(
    @CurrentUser() user: AuthUser,
    @Param('buyerCompanyId') buyerCompanyId: string,
    @Body() dto: CreateCustomerNoteDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.companiesService.addCustomerNote(user, buyerCompanyId, dto.body, activeCompanyId);
  }

  @Delete('customers/:buyerCompanyId/notes/:noteId')
  deleteCustomerNote(
    @CurrentUser() user: AuthUser,
    @Param('noteId') noteId: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.companiesService.deleteCustomerNote(user, noteId, activeCompanyId);
  }

  @Get('customers/:buyerCompanyId')
  customerDetail(
    @CurrentUser() user: AuthUser,
    @Param('buyerCompanyId') buyerCompanyId: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.companiesService.customerDetail(user, buyerCompanyId, activeCompanyId);
  }
}
