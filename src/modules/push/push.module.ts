import { Module } from '@nestjs/common';
import { PushController } from '../../controllers/push/push.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { PushService } from '../../services/push/push.service';

@Module({
  imports: [PrismaModule],
  controllers: [PushController],
  providers: [PushService],
  exports: [PushService],
})
export class PushModule {}
