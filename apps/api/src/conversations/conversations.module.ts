import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ElevenLabsClient } from '../assistant/elevenlabs.client';
import { NotificationsModule } from '../notifications/notifications.module';
import { ConversationsController } from './conversations.controller';
import { ConversationsGateway } from './conversations.gateway';
import { ConversationsService } from './conversations.service';

@Module({
  imports: [AuthModule, NotificationsModule],
  controllers: [ConversationsController],
  // ElevenLabs transcribe las notas de voz del chat.
  providers: [ConversationsService, ConversationsGateway, ElevenLabsClient],
  exports: [ConversationsService],
})
export class ConversationsModule {}
