import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrismaModule } from '../prisma/prisma.module';
import { BillingAdminController } from './billing-admin.controller';
import { BillingMeController } from './billing-me.controller';
import { BillingPaymentsService } from './billing-payments.service';
import { BillingReportsService } from './billing-reports.service';
import { BillingSettlementsService } from './billing-settlements.service';
import { BillingService } from './billing.service';
import { MonetizationController } from './monetization.controller';
import { MonetizationService } from './monetization.service';

@Module({
  imports: [PrismaModule, NotificationsModule],
  controllers: [BillingAdminController, BillingMeController, MonetizationController],
  providers: [
    BillingService,
    BillingSettlementsService,
    BillingPaymentsService,
    BillingReportsService,
    MonetizationService,
  ],
  exports: [
    BillingService,
    BillingSettlementsService,
    BillingPaymentsService,
    BillingReportsService,
    MonetizationService,
  ],
})
export class BillingModule {}
