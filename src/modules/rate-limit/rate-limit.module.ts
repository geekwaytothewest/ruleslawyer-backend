import { Global, Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { UserThrottlerGuard } from '../../guards/auth/user-throttler.guard';
import {
  DEFAULT_ROUTE_LIMIT,
  USER_TOTAL_LIMIT,
} from '../../guards/auth/rate-limit';

/**
 * Global so `JwtAuthGuard`, which is instantiated in every feature module
 * through `@UseGuards`, can inject `UserThrottlerGuard`.
 */
@Global()
@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [
        // Per user, per route (the default key includes class + handler).
        { name: 'default', ...DEFAULT_ROUTE_LIMIT },
        // Per user, all routes combined: the key leaves out the route.
        {
          name: 'userTotal',
          ...USER_TOTAL_LIMIT,
          generateKey: (_context, tracker, name) => `${name}:${tracker}`,
        },
      ],
      errorMessage:
        'Too many requests, please slow down and try again shortly.',
    }),
  ],
  providers: [UserThrottlerGuard],
  exports: [UserThrottlerGuard],
})
export class RateLimitModule {}
