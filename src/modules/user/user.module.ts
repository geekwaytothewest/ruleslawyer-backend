import { Module } from '@nestjs/common';
import { UserService } from '../../services/user/user.service';
import { PrismaService } from '../../services/prisma/prisma.service';
import { UserController } from '../../controllers/user/user.controller';
import { AttendeeService } from '../../services/attendee/attendee.service';

@Module({
  controllers: [UserController],
  providers: [UserService, AttendeeService, PrismaService],
  exports: [UserService],
})
export class UserModule {}
