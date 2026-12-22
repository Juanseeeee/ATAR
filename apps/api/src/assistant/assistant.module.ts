import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { CatalogModule } from '../catalog/catalog.module';
import { CompaniesModule } from '../companies/companies.module';
import { ConversationsModule } from '../conversations/conversations.module';
import { LocationsModule } from '../locations/locations.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { QuotesModule } from '../quotes/quotes.module';
import { RequestsModule } from '../requests/requests.module';
import { AdvisorOrdersService } from './advisor-orders.service';
import { AdvisorService } from './advisor.service';
import { BuyerActionsService } from './buyer-actions.service';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { ChatQuoteAi } from './chat-quote.ai';
import { ChatQuotesController } from './chat-quotes.controller';
import { ChatQuotesService } from './chat-quotes.service';
import { RecordsAnswerAi } from './records-answer.ai';
import { ElevenLabsClient } from './elevenlabs.client';
import { HomeBriefingService } from './home-briefing.service';
import { RequestAssistantAi } from './request-assistant.ai';
import { SellerAdvisorAi } from './seller-advisor.ai';
import { SellerAdvisorService } from './seller-advisor.service';
import { SupplierAdvisorAi } from './supplier-advisor.ai';
import { SupplierSearchService } from './supplier-search';

@Module({
  imports: [
    AuthModule,
    BillingModule,
    CatalogModule,
    CompaniesModule,
    ConversationsModule,
    LocationsModule,
    RequestsModule,
    NotificationsModule,
    QuotesModule,
  ],
  controllers: [AssistantController, ChatQuotesController],
  providers: [
    AssistantService,
    AdvisorService,
    AdvisorOrdersService,
    BuyerActionsService,
    ChatQuotesService,
    ChatQuoteAi,
    RequestAssistantAi,
    SupplierAdvisorAi,
    SellerAdvisorAi,
    SellerAdvisorService,
    RecordsAnswerAi,
    SupplierSearchService,
    ElevenLabsClient,
    HomeBriefingService,
  ],
})
export class AssistantModule {}
