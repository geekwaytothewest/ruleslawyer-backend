import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Throttler keyed on the authenticated user instead of the client IP.
 *
 * Not registered as a global guard on purpose: global guards run before the
 * method-level `JwtAuthGuard`, when `req.user` isn't set yet. `JwtAuthGuard`
 * calls this after passport has verified the token, so the tracker is a
 * verified `sub` and can't be forged to dodge the limit. See rate-limit.ts.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const sub = req.user?.sub;
    if (typeof sub === 'string' && sub.length > 0) {
      return `user:${sub}`;
    }
    // Only reached if a route throttles without authenticating first.
    return `ip:${await super.getTracker(req)}`;
  }
}
