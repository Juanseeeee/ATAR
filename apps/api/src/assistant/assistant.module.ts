import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { LocationsModule } from '../locations/locations.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { QuotesModule } from '../quotes/quotes.module';
import { RequestsModule } from '../requests/requests.module';
import { AdvisorOrdersService } from './advisor-orders.service';
import { AdvisorService } from './advisor.service';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { ChatQuoteAi } from './chat-quote.ai';
import { ChatQuotesController } from './chat-quotes.controller';
import { ChatQuotesService } from './chat-quotes.service';
import { ElevenLabsClient } from './elevenlabs.client';
import { RequestAssistantAi } from './request-assistant.ai';
import { SellerAdvisorAi } from './seller-advisor.ai';
import { SellerAdvisorService } from './seller-advisor.service';
import { SupplierAdvisorAi } from './supplier-advisor.ai';
import { SupplierSearchService } from './supplier-search';

@Module({
  imports: [AuthModule, CatalogModule, ConversationsModule, LocationsModule, RequestsModule, NotificationsModule, QuotesModule],
  controllers: [AssistantController, ChatQuotesController],
  providers: [
    AssistantService,
    AdvisorService,
    AdvisorOrdersService,
    ChatQuotesService,
    ChatQuoteAi,
    RequestAssistantAi,
    SupplierAdvisorAi,
    SellerAdvisorAi,
    SellerAdvisorService,
    SupplierSearchService,
    ElevenLabsClient,
  ],
})
export class AssistantModule {}
