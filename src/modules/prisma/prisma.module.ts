import { Module } from '@nestjs/common';
import { PrismaService } from '../../services/prisma/prisma.service';

/**
 * The app's one database connection pool. Import this module to use
 * PrismaService, and never list PrismaService in `providers`: each module that
 * does gets its own copy, with a whole pool of its own.
 */
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
