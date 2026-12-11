import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PositioningController } from './positioning.controller';
import { PositioningService } from './positioning.service';

@Module({
  imports: [PrismaModule, NotificationsModule],
  controllers: [PositioningController],
  providers: [PositioningService],
  exports: [PositioningService],
})
export class PositioningModule {}
