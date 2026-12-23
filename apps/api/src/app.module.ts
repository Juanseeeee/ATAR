import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AdminModule } from './admin/admin.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AssistantModule } from './assistant/assistant.module';
import { AuthModule } from './auth/auth.module';
import { BillingModule } from './billing/billing.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { DocumentsModule } from './documents/documents.module';
import { PositioningModule } from './positioning/positioning.module';
import { CatalogModule } from './catalog/catalog.module';
import { CompaniesModule } from './companies/companies.module';
import { ConversationsModule } from './conversations/conversations.module';
import { LocationsModule } from './locations/locations.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ArcaModule } from './arca/arca.module';
import { OperationsModule } from './operations/operations.module';
import { PrismaModule } from './prisma/prisma.module';
import { QuotesModule } from './quotes/quotes.module';
import { RepresentationModule } from './representation/representation.module';
import { RequestsModule } from './requests/requests.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // El primero que define una variable gana: apps/api/.env, después el .env de la raíz del monorepo.
      envFilePath: ['.env', '.env.local', '../../.env'],
    }),
    PrismaModule,
    UsersModule,
    AuthModule,
    AdminModule,
    AssistantModule,
    BillingModule,
    PositioningModule,
    DashboardModule,
    DocumentsModule,
    CatalogModule,
    CompaniesModule,
    ConversationsModule,
    LocationsModule,
    NotificationsModule,
    OperationsModule,
    ArcaModule,
    RepresentationModule,
    RequestsModule,
    QuotesModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
