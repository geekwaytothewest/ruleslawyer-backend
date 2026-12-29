import { Module } from '@nestjs/common';
import { PushController } from '../../controllers/push/push.controller';
import { PrismaService } from '../../services/prisma/prisma.service';
import { PushService } from '../../services/push/push.service';

@Module({
  controllers: [PushController],
  providers: [PushService, PrismaService],
  exports: [PushService],
})
export class PushModule {}
