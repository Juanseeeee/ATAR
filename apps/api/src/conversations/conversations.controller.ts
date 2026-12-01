import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.interface';
import { ActiveCompanyId } from '../auth/decorators/active-company.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ConversationsService } from './conversations.service';
import { CreateDirectConversationDto } from './dto/create-direct-conversation.dto';
import { CreateProductConversationDto } from './dto/create-product-conversation.dto';
import { ListConversationsQueryDto } from './dto/list-conversations-query.dto';
import { ListMessagesQueryDto } from './dto/list-messages-query.dto';
import { SendMessageDto } from './dto/send-message.dto';

@UseGuards(JwtAuthGuard)
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: ListConversationsQueryDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.conversationsService.list(user, query, activeCompanyId);
  }

  /** Otras empresas proveedoras con las que se puede abrir un chat directo. */
  @Get('contacts')
  listContacts(@CurrentUser() user: AuthUser, @ActiveCompanyId() activeCompanyId?: string) {
    return this.conversationsService.listContacts(user, activeCompanyId);
  }

  /** Abre (o retoma) el chat directo con otra empresa proveedora. */
  @Post('direct')
  getOrCreateDirect(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateDirectConversationDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.conversationsService.getOrCreateDirect(user, dto.companyId, activeCompanyId);
  }

  /** El comprador abre (o retoma) una consulta general con una empresa proveedora. */
  @Post('supplier')
  getOrCreateSupplierInquiry(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateDirectConversationDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.conversationsService.getOrCreateSupplierInquiry(user, dto.companyId, activeCompanyId);
  }

  @Post('product')
  getOrCreateByProduct(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateProductConversationDto,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.conversationsService.getOrCreateByProduct(user, dto, activeCompanyId);
  }

  @Post('quote/:quoteId')
  getOrCreateByQuote(
    @CurrentUser() user: AuthUser,
    @Param('quoteId') quoteId: string,
  ) {
    return this.conversationsService.getOrCreateByQuote(user, quoteId);
  }

  @Post('request/:requestId')
  getOrCreateByRequest(
    @CurrentUser() user: AuthUser,
    @Param('requestId') requestId: string,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return this.conversationsService.getOrCreateByRequest(user, requestId, activeCompanyId);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: ListMessagesQueryDto,
  ) {
    return this.conversationsService.findOne(user, id, query);
  }

  @Post(':id/messages')
  sendMessage(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.conversationsService.sendMessage(user, id, dto);
  }

  @Post(':id/read')
  markAsRead(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.conversationsService.markAsRead(user, id);
  }
}
