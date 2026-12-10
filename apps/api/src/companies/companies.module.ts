import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { LocationsModule } from '../locations/locations.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { CompaniesController } from './companies.controller';
import { CompaniesService } from './companies.service';
import { PublicCompaniesController } from './public-companies.controller';
import { SellerInvitationsService } from './seller-invitations.service';
import { SupplierDataController } from './supplier-data.controller';
import { SupplierDataService } from './supplier-data.service';

@Module({
  imports: [PrismaModule, UsersModule, LocationsModule, NotificationsModule],
  controllers: [CompaniesController, PublicCompaniesController, SupplierDataController],
  providers: [CompaniesService, SupplierDataService, SellerInvitationsService],
  exports: [CompaniesService, SupplierDataService],
})
export class CompaniesModule {}
