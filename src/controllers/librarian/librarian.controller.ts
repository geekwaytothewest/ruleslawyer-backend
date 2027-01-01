import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  LibrarianCheckOutEntity,
  LibrarianCopyEntity,
} from '../../common/entities/librarian.entity';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { LibrarianGuard } from '../../guards/librarian/librarian.guard';
import { User } from '../../modules/authz/user.decorator';
import { LibrarianService } from '../../services/librarian/librarian.service';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';
import { CheckOutCopyDto, SearchCopiesDto } from './dto/librarian.dto';

// The library desk at a convention. `:code` is a copy's barcode or the ID on
// its label, with or without leading zeroes.
@ApiTags('librarian')
@ApiBearerAuth('jwt')
@UseGuards(JwtAuthGuard, LibrarianGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
@Controller('con/:conId')
export class LibrarianController {
  ctx: Context;

  constructor(
    private readonly librarianService: LibrarianService,
    private readonly prismaService: PrismaService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  @ApiOkResponse({
    type: LibrarianCheckOutEntity,
    isArray: true,
    description: 'Games that are out, most recently checked out first.',
  })
  @Get('checkOuts/recent')
  async recentCheckOuts(@Param('conId', ParseIntPipe) conId: number) {
    return await this.librarianService.recentCheckOuts(conId, this.ctx);
  }

  @ApiOkResponse({
    type: LibrarianCheckOutEntity,
    isArray: true,
    description: 'Games that are out, out the longest first.',
  })
  @Get('checkOuts/longest')
  async longestCheckOuts(@Param('conId', ParseIntPipe) conId: number) {
    return await this.librarianService.longestCheckOuts(conId, this.ctx);
  }

  @ApiOkResponse({ type: LibrarianCopyEntity, isArray: true })
  @Get('copies')
  async searchCopies(
    @Param('conId', ParseIntPipe) conId: number,
    @Query() { search }: SearchCopiesDto,
  ) {
    return await this.librarianService.searchCopies(conId, search, this.ctx);
  }

  @ApiOkResponse({ type: LibrarianCopyEntity })
  @ApiNotFoundResponse({ description: 'No such copy.' })
  @Get('copy/:code')
  async copy(
    @Param('conId', ParseIntPipe) conId: number,
    @Param('code') code: string,
  ) {
    return await this.librarianService.copy(conId, code, this.ctx);
  }

  @ApiCreatedResponse({ type: LibrarianCheckOutEntity })
  @ApiNotFoundResponse({ description: 'No such copy or attendee.' })
  @ApiConflictResponse({
    description:
      'The copy is already out, the badge was reported lost, or the attendee already has a game out.',
  })
  @Post('copy/:code/checkOut')
  async checkOut(
    @Param('conId', ParseIntPipe) conId: number,
    @Param('code') code: string,
    @Body() { badge, overrideLimit }: CheckOutCopyDto,
    @User() user: any,
  ) {
    return await this.librarianService.checkOut(
      conId,
      code,
      { badge, overrideLimit: overrideLimit ?? false },
      user,
      this.ctx,
    );
  }

  @ApiCreatedResponse({ type: LibrarianCheckOutEntity })
  @ApiNotFoundResponse({ description: 'No such copy.' })
  @ApiConflictResponse({ description: 'The copy is already in.' })
  @Post('copy/:code/checkIn')
  async checkIn(
    @Param('conId', ParseIntPipe) conId: number,
    @Param('code') code: string,
  ) {
    return await this.librarianService.checkIn(conId, code, this.ctx);
  }
}
