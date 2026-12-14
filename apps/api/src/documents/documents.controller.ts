import {
  Controller,
  Get,
  Header,
  Param,
  Post,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import type { AuthUser } from '../auth/auth-user.interface';
import { ActiveCompanyId } from '../auth/decorators/active-company.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DocumentsService, type GeneratedDocument } from './documents.service';

function send(res: Response, doc: GeneratedDocument) {
  res.setHeader('Content-Type', 'application/pdf');
  // inline: el navegador lo abre en su visor (en el celular, el visor nativo).
  res.setHeader('Content-Disposition', `inline; filename="${doc.fileName}"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  return new StreamableFile(doc.buffer);
}

/** PDF de solicitud de pedido, cotizacion y orden de compra. */
@UseGuards(JwtAuthGuard)
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get('requests/:id')
  @Header('Cache-Control', 'no-store')
  async request(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return send(
      res,
      await this.documents.requestDocument(user, id, activeCompanyId),
    );
  }

  @Get('quotes/:id')
  @Header('Cache-Control', 'no-store')
  async quote(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return send(
      res,
      await this.documents.quoteDocument(user, id, activeCompanyId),
    );
  }

  /** Emite la orden de compra (comprador) y devuelve su PDF. */
  @Post('orders/:requestId/issue')
  @Header('Cache-Control', 'no-store')
  async issueOrder(
    @CurrentUser() user: AuthUser,
    @Param('requestId') requestId: string,
    @Res({ passthrough: true }) res: Response,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return send(
      res,
      await this.documents.issueOrder(user, requestId, activeCompanyId),
    );
  }

  @Get('orders/:requestId')
  @Header('Cache-Control', 'no-store')
  async order(
    @CurrentUser() user: AuthUser,
    @Param('requestId') requestId: string,
    @Res({ passthrough: true }) res: Response,
    @ActiveCompanyId() activeCompanyId?: string,
  ) {
    return send(
      res,
      await this.documents.orderDocument(user, requestId, activeCompanyId),
    );
  }
}
