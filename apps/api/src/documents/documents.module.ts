import { Module } from '@nestjs/common';
import { ConversationsModule } from '../conversations/conversations.module';
import { QuotesModule } from '../quotes/quotes.module';
import { RequestsModule } from '../requests/requests.module';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';

@Module({
  imports: [RequestsModule, QuotesModule, ConversationsModule],
  controllers: [DocumentsController],
  providers: [DocumentsService],
})
export class DocumentsModule {}
