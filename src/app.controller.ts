import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { UserService } from './services/user/user.service';
import { Context } from './services/prisma/context';
import { PrismaService } from './services/prisma/prisma.service';

/**
 * How long a status answer is reused. The endpoint is public and unthrottled,
 * so without this every request would cost a database query.
 */
const STATUS_CACHE_MS = 5_000;

@ApiTags('status')
@Controller('api')
export class AppController {
  ctx: Context;
  private cached?: { status: Promise<string>; expiresAt: number };

  constructor(
    private readonly userService: UserService,
    private readonly prismaService: PrismaService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  @Get('status')
  async status() {
    const now = Date.now();
    // The promise is cached, not its result, so requests that arrive while the
    // query is running share it. The time counts from the start of the query,
    // so one that hangs is retried too.
    if (!this.cached || now >= this.cached.expiresAt) {
      this.cached = {
        status: this.checkStatus(),
        expiresAt: now + STATUS_CACHE_MS,
      };
    }
    return this.cached.status;
  }

  private async checkStatus() {
    try {
      const userCount = await this.userService.getUserCount(this.ctx);

      if (userCount === 0) {
        return 'initialized';
      }

      return 'live';
    } catch (error) {
      return 'no database connection';
    }
  }
}
