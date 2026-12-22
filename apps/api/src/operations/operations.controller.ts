import {
  Body,
  Controller,
  Delete,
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
import {
  AttachDocumentDto,
  CloseOrderDto,
  ConfirmReceiptDto,
  CreateDeliveryDto,
  ReadInvoiceDto,
  RegisterInvoiceDto,
} from './dto/operations.dto';
import { FollowUpService } from './follow-up.service';
import { OperationsAdminService } from './operations-admin.service';
import { OperationsService } from './operations.service';

function sendFile(
  res: Response,
  file: { fileName: string; mimeType: string; buffer: Buffer },
) {
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${file.fileName.replace(/"/g, '')}"`,
  );
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  return new StreamableFile(file.buffer);
}

/** Seguimiento de la orden: entregas, recepcion, facturas y archivos. */
@UseGuards(JwtAuthGuard)
@Controller('operations')
export class OperationsController {
  constructor(private readonly operations: OperationsService) {}

  @Get(':requestId/tracking')
  tracking(
    @CurrentUser() user: AuthUser,
    @Param('requestId') requestId: string,
    @ActiveCompanyId() active?: string,
  ) {
    return this.operations.tracking(user, requestId, active);
  }

  @Post(':requestId/deliveries')
  createDelivery(
    @CurrentUser() user: AuthUser,
    @Param('requestId') requestId: string,
    @Body() dto: CreateDeliveryDto,
    @ActiveCompanyId() active?: string,
  ) {
    return this.operations.createDelivery(user, requestId, dto, active);
  }

  @Post('deliveries/:deliveryId/remito')
  attachRemito(
    @CurrentUser() user: AuthUser,
    @Param('deliveryId') deliveryId: string,
    @Body() dto: AttachDocumentDto,
    @ActiveCompanyId() active?: string,
  ) {
    return this.operations.attachRemito(user, deliveryId, dto.file, active);
  }

  @Post('deliveries/:deliveryId/receipt')
  confirmDelivery(
    @CurrentUser() user: AuthUser,
    @Param('deliveryId') deliveryId: string,
    @Body() dto: ConfirmReceiptDto,
    @ActiveCompanyId() active?: string,
  ) {
    return this.operations.confirmDelivery(user, deliveryId, dto, active);
  }

  @Get('deliveries/:deliveryId/pdf')
  @Header('Cache-Control', 'no-store')
  async deliveryPdf(
    @CurrentUser() user: AuthUser,
    @Param('deliveryId') deliveryId: string,
    @Res({ passthrough: true }) res: Response,
    @ActiveCompanyId() active?: string,
  ) {
    const pdf = await this.operations.deliveryPdf(user, deliveryId, active);
    return sendFile(res, {
      fileName: pdf.fileName,
      mimeType: 'application/pdf',
      buffer: pdf.buffer,
    });
  }

  @Post(':requestId/close')
  close(
    @CurrentUser() user: AuthUser,
    @Param('requestId') requestId: string,
    @Body() dto: CloseOrderDto,
    @ActiveCompanyId() active?: string,
  ) {
    return this.operations.closeWithBalance(user, requestId, dto, active);
  }

  @Post(':requestId/invoices/read')
  readInvoice(
    @CurrentUser() user: AuthUser,
    @Param('requestId') requestId: string,
    @Body() dto: ReadInvoiceDto,
    @ActiveCompanyId() active?: string,
  ) {
    return this.operations.readInvoice(user, requestId, dto, active);
  }

  @Post(':requestId/invoices')
  registerInvoice(
    @CurrentUser() user: AuthUser,
    @Param('requestId') requestId: string,
    @Body() dto: RegisterInvoiceDto,
    @ActiveCompanyId() active?: string,
  ) {
    return this.operations.registerInvoice(user, requestId, dto, active);
  }

  @Delete('invoices/:invoiceId')
  deleteInvoice(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
    @ActiveCompanyId() active?: string,
  ) {
    return this.operations.deleteInvoice(user, invoiceId, active);
  }

  @Get('documents/:documentId')
  @Header('Cache-Control', 'no-store')
  async document(
    @CurrentUser() user: AuthUser,
    @Param('documentId') documentId: string,
    @Res({ passthrough: true }) res: Response,
    @ActiveCompanyId() active?: string,
  ) {
    const file = await this.operations.document(user, documentId, active);
    return sendFile(res, {
      fileName: file.fileName,
      mimeType: file.mimeType,
      buffer: file.data,
    });
  }
}

/** Tablero de operaciones de ATAR y seguimiento automatico. */
@UseGuards(JwtAuthGuard)
@Controller('admin/operations')
export class OperationsAdminController {
  constructor(
    private readonly admin: OperationsAdminService,
    private readonly followUp: FollowUpService,
  ) {}

  @Get()
  overview(@CurrentUser() user: AuthUser) {
    return this.admin.overview(user);
  }

  @Post('follow-up/run')
  runFollowUp(@CurrentUser() user: AuthUser) {
    return this.followUp.runManually(user);
  }
}

/**
 * Recepcion por QR / enlace, sin usuario: el codigo secreto de la entrega es
 * la credencial. Solo expone lo necesario para recibir (sin precios).
 */
@Controller('public/receipts')
export class PublicReceiptsController {
  constructor(private readonly operations: OperationsService) {}

  @Get(':token')
  @Header('Cache-Control', 'no-store')
  view(@Param('token') token: string) {
    return this.operations.receiptByToken(token);
  }

  @Post(':token')
  confirm(@Param('token') token: string, @Body() dto: ConfirmReceiptDto) {
    return this.operations.confirmByToken(token, dto);
  }
}
