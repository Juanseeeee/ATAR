import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { LocationsModule } from '../locations/locations.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RequestsModule } from '../requests/requests.module';
import { AdvisorOrdersService } from './advisor-orders.service';
import { AdvisorService } from './advisor.service';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { ElevenLabsClient } from './elevenlabs.client';
import { RequestAssistantAi } from './request-assistant.ai';
import { SupplierAdvisorAi } from './supplier-advisor.ai';
import { SupplierSearchService } from './supplier-search';

@Module({
  imports: [AuthModule, CatalogModule, ConversationsModule, LocationsModule, RequestsModule, NotificationsModule],
  controllers: [AssistantController],
  providers: [AssistantService, AdvisorService, AdvisorOrdersService, RequestAssistantAi, SupplierAdvisorAi, SupplierSearchService, ElevenLabsClient],
})
export class AssistantModule {}
