import { Module } from '@nestjs/common';
import { UserService } from '../../services/user/user.service';
import { PrismaModule } from '../prisma/prisma.module';
import { UserController } from '../../controllers/user/user.controller';
import { AttendeeService } from '../../services/attendee/attendee.service';
import { CheckOutModule } from '../check-out/check-out.module';

@Module({
  imports: [PrismaModule, CheckOutModule],
  controllers: [UserController],
  providers: [UserService, AttendeeService],
  exports: [UserService],
})
export class UserModule {}
