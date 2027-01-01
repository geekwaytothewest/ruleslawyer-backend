import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './jwt.strategy';
import { UserService } from '../../services/user/user.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [
    PrismaModule,
    PassportModule.register({ defaultStrategy: 'gwJwt' }),
  ],
  providers: [JwtStrategy, UserService],
  exports: [PassportModule, UserService],
})
export class AuthzModule {}
