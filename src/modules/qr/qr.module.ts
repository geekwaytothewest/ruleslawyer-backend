import { Module } from '@nestjs/common';
import { PrismaService } from '../../services/prisma/prisma.service';
import { QrController } from '../../controllers/qr/qr.controller';
import { AttendeeModule } from '../attendee/attendee.module';
import { UserConventionPermissionsModule } from '../user-convention-permissions/user-convention-permissions.module';

@Module({
  // AttendeeModule exports AttendeeService (used for the QR code lookup).
  imports: [AttendeeModule, UserConventionPermissionsModule],
  controllers: [QrController],
  providers: [PrismaService],
})
export class QrModule {}
