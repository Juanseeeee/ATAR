import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.interface';
import { ActiveCompanyId } from '../auth/decorators/active-company.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdvisorOrdersService } from './advisor-orders.service';
import { AdvisorService } from './advisor.service';
import { AssistantService } from './assistant.service';
import { AdvisorOptionsDto, AdvisorRequestQuotesDto, AdvisorSendToSellerDto, AdvisorSupplierSellersDto } from './dto/advisor-orders.dto';
import { AdvisorRankDto, AssistantSpeakDto, AssistantTranscribeDto, AssistantTurnDto } from './dto/assistant.dto';
import { SellerInterpretDto } from './dto/seller-advisor.dto';
import { HomeBriefingService } from './home-briefing.service';
import { SellerAdvisorService } from './seller-advisor.service';

/**
 * Asistente del comprador: el asesor de compra (pantalla principal), el armado
 * de solicitudes por voz o foto, y la voz (transcripcion y lectura).
 */
@UseGuards(JwtAuthGuard)
@Controller('assistant')
export class AssistantController {
  constructor(
    private readonly assistantService: AssistantService,
    private readonly advisorService: AdvisorService,
    private readonly advisorOrders: AdvisorOrdersService,
    private readonly sellerAdvisor: SellerAdvisorService,
    private readonly briefing: HomeBriefingService,
  ) {}

  /** Inicio de ATARIA: los pendientes del comprador, como botones. */
  @Get('home/buyer')
  buyerHome(@CurrentUser() user: AuthUser, @ActiveCompanyId() activeCompanyId?: string) {
    return this.briefing.buyer(user, activeCompanyId);
  }

  /** Inicio de ATARIA de ventas: pedidos, entregas, facturas y (al dueño) los vendedores. */
  @Get('home/supplier')
  supplierHome(@CurrentUser() user: AuthUser, @ActiveCompanyId() activeCompanyId?: string) {
    return this.briefing.supplier(user, activeCompanyId);
  }

  /** Que partes estan configuradas (para mostrar u ocultar el microfono y la voz). */
  @Get('status')
  status() {
    return this.assistantService.status();
  }

  @Post('turn')
  @HttpCode(200)
  turn(@CurrentUser() user: AuthUser, @Body() dto: AssistantTurnDto, @ActiveCompanyId() activeCompanyId?: string) {
    return this.assistantService.turn(user, dto, activeCompanyId);
  }

  /** Asesor de compra: interpreta el mensaje y devuelve opciones, proveedores o el contacto. */
  @Post('advisor/turn')
  @HttpCode(200)
  advisorTurn(@CurrentUser() user: AuthUser, @Body() dto: AssistantTurnDto, @ActiveCompanyId() activeCompanyId?: string) {
    return this.advisorService.turn(user, dto, activeCompanyId);
  }

  /** Botones "mas cercanos / mejor precio / mejor calificados". */
  @Post('advisor/rank')
  @HttpCode(200)
  advisorRank(@CurrentUser() user: AuthUser, @Body() dto: AdvisorRankDto, @ActiveCompanyId() activeCompanyId?: string) {
    return this.advisorService.rank(user, dto, activeCompanyId);
  }

  /** "Pedir cotizaciones": cuantos proveedores hay para cada forma de ordenar. */
  @Post('advisor/options')
  @HttpCode(200)
  advisorOptions(@CurrentUser() user: AuthUser, @Body() dto: AdvisorOptionsDto, @ActiveCompanyId() activeCompanyId?: string) {
    return this.advisorService.options(user, dto, activeCompanyId);
  }

  /** Vendedores con los que el comprador ya trabajo ("Enviar a mi vendedor"). */
  @Get('advisor/my-sellers')
  advisorMySellers(@CurrentUser() user: AuthUser, @ActiveCompanyId() activeCompanyId?: string) {
    return this.advisorOrders.mySellers(user, activeCompanyId);
  }

  /** Manda el pedido a una empresa, asignado al vendedor que atiende al cliente. */
  @Post('advisor/send-to-seller')
  advisorSendToSeller(@CurrentUser() user: AuthUser, @Body() dto: AdvisorSendToSellerDto, @ActiveCompanyId() activeCompanyId?: string) {
    return this.advisorOrders.sendToSeller(user, dto, activeCompanyId);
  }

  /** Manda la misma ficha a los proveedores elegidos para que coticen. */
  @Post('advisor/request-quotes')
  advisorRequestQuotes(@CurrentUser() user: AuthUser, @Body() dto: AdvisorRequestQuotesDto, @ActiveCompanyId() activeCompanyId?: string) {
    return this.advisorOrders.requestQuotes(user, dto, activeCompanyId);
  }

  /** Los vendedores de cada empresa elegida, para que el comprador elija con quién hablar. */
  @Post('advisor/supplier-sellers')
  @HttpCode(200)
  advisorSupplierSellers(@CurrentUser() user: AuthUser, @Body() dto: AdvisorSupplierSellersDto, @ActiveCompanyId() activeCompanyId?: string) {
    return this.advisorOrders.supplierSellers(user, dto.supplierCompanyIds, activeCompanyId);
  }

  /** ATARIA de ventas: que quiere el vendedor y con que datos (las tarjetas las arma la pantalla). */
  @Post('seller/interpret')
  @HttpCode(200)
  sellerInterpret(
    @CurrentUser() user: AuthUser,
    @Body() dto: SellerInterpretDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.sellerAdvisor.interpret(user, dto, activeCompanyId);
  }

  @Post('transcribe')
  @HttpCode(200)
  transcribe(@CurrentUser() user: AuthUser, @Body() dto: AssistantTranscribeDto) {
    return this.assistantService.transcribe(user, dto);
  }

  @Post('speak')
  @HttpCode(200)
  speak(@CurrentUser() user: AuthUser, @Body() dto: AssistantSpeakDto) {
    return this.assistantService.speak(user, dto);
  }
}
