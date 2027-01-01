import { Module } from '@nestjs/common';
import { LibrarianController } from '../../controllers/librarian/librarian.controller';
import { LibrarianService } from '../../services/librarian/librarian.service';
import { PrismaService } from '../../services/prisma/prisma.service';
import { CheckOutModule } from '../check-out/check-out.module';
import { ConventionModule } from '../convention/convention.module';
import { OrganizationModule } from '../organization/organization.module';

@Module({
  imports: [CheckOutModule, ConventionModule, OrganizationModule],
  controllers: [LibrarianController],
  providers: [LibrarianService, PrismaService],
})
export class LibrarianModule {}
