import {
  Body,
  Controller,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.interface';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ChatQuotesService } from './chat-quotes.service';
import { CreateChatQuoteDto } from './dto/chat-quote.dto';

/** Cotizar desde el chat: el vendedor arma una cotización con ayuda de ATARIA. */
@UseGuards(JwtAuthGuard)
@Controller('conversations')
export class ChatQuotesController {
  constructor(private readonly chatQuotes: ChatQuotesService) {}

  /** ATARIA lee la conversación y propone los renglones (no guarda nada). */
  @Post(':id/quote-draft')
  @HttpCode(200)
  draft(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chatQuotes.draft(user, id);
  }

  /** Envía la cotización al cliente del chat. */
  @Post(':id/quote')
  create(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateChatQuoteDto,
  ) {
    return this.chatQuotes.create(user, id, dto);
  }
}
