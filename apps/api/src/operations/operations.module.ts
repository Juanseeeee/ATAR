import { Module } from '@nestjs/common';
import { RequestAssistantAi } from '../assistant/request-assistant.ai';
import { BillingModule } from '../billing/billing.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { FollowUpService } from './follow-up.service';
import { InvoiceReaderAi } from './invoice-reader.ai';
import { OperationsAdminService } from './operations-admin.service';
import {
  OperationsAdminController,
  OperationsController,
  PublicReceiptsController,
} from './operations.controller';
import { OperationsService } from './operations.service';
import { TraceService } from './trace.service';

@Module({
  imports: [NotificationsModule, BillingModule],
  controllers: [
    OperationsController,
    OperationsAdminController,
    PublicReceiptsController,
  ],
  providers: [
    TraceService,
    OperationsService,
    OperationsAdminService,
    FollowUpService,
    InvoiceReaderAi,
    RequestAssistantAi,
  ],
  exports: [TraceService, OperationsService],
})
export class OperationsModule {}
