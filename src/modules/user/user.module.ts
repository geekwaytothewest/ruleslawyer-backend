import { Module } from '@nestjs/common';
import { UserService } from '../../services/user/user.service';
import { PrismaService } from '../../services/prisma/prisma.service';
import { UserController } from '../../controllers/user/user.controller';
import { AttendeeService } from '../../services/attendee/attendee.service';
import { CheckOutModule } from '../check-out/check-out.module';

@Module({
  imports: [CheckOutModule],
  controllers: [UserController],
  providers: [UserService, AttendeeService, PrismaService],
  exports: [UserService],
})
export class UserModule {}
