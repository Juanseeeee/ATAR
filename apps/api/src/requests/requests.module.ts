import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OperationsModule } from '../operations/operations.module';
import { AssignmentsService } from './assignments.service';
import { RequestsController } from './requests.controller';
import { RequestsService } from './requests.service';

@Module({
  imports: [NotificationsModule, BillingModule, OperationsModule],
  controllers: [RequestsController],
  providers: [RequestsService, AssignmentsService],
  exports: [RequestsService, AssignmentsService],
})
export class RequestsModule {}
