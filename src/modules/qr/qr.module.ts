import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { QrController } from '../../controllers/qr/qr.controller';
import { AttendeeModule } from '../attendee/attendee.module';
import { UserConventionPermissionsModule } from '../user-convention-permissions/user-convention-permissions.module';

@Module({
  // AttendeeModule exports AttendeeService (used for the QR code lookup).
  imports: [PrismaModule, AttendeeModule, UserConventionPermissionsModule],
  controllers: [QrController],
})
export class QrModule {}
