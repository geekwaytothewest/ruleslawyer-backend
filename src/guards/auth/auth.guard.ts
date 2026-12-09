import { Injectable, ExecutionContext, Optional } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { UserThrottlerGuard } from './user-throttler.guard';

/**
 * Authenticates the request, then rate-limits it per user.
 *
 * Throttling lives here because every authenticated route already lists this
 * guard first, and only after passport runs is there a verified user to key
 * the limit on (see rate-limit.ts). The throttler is provided by the global
 * RateLimitModule; it is optional only so unit tests that build controllers
 * without that module still compile. app.module.spec checks it is wired up.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('gwJwt') {
  constructor(@Optional() readonly throttler?: UserThrottlerGuard) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    if (request.method === 'OPTIONS') {
      return true;
    }
    return this.authenticateThenThrottle(context);
  }

  private async authenticateThenThrottle(
    context: ExecutionContext,
  ): Promise<boolean> {
    // super.canActivate throws UnauthorizedException on failure, so reaching
    // the throttle means the user is authenticated.
    const authenticated = (await super.canActivate(context)) as boolean;
    if (!authenticated || !this.throttler) {
      return authenticated;
    }
    return this.throttler.canActivate(context);
  }
}
