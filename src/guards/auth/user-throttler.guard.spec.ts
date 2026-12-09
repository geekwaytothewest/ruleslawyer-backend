import { Controller, ExecutionContext, Get } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerException } from '@nestjs/throttler';
import { createMock } from '@golevelup/ts-jest';
import { UserThrottlerGuard } from './user-throttler.guard';
import { RateLimitModule } from '../../modules/rate-limit/rate-limit.module';
import {
  DEFAULT_ROUTE_LIMIT,
  ThrottleExpensive,
  ThrottleGuessable,
  USER_TOTAL_LIMIT,
} from './rate-limit';

@Controller()
class TestController {
  @Get('a')
  routeA() {}

  @Get('b')
  routeB() {}

  @ThrottleExpensive()
  @Get('expensive')
  expensive() {}

  @ThrottleGuessable()
  @Get('guessable')
  guessable() {}
}

describe('UserThrottlerGuard', () => {
  let guard: UserThrottlerGuard;

  beforeEach(async () => {
    // A fresh module per test gives each test fresh in-memory counters.
    const module = await Test.createTestingModule({
      imports: [RateLimitModule],
    }).compile();
    guard = module.get(UserThrottlerGuard);
    await guard.onModuleInit();
  });

  const contextFor = (
    handler: keyof TestController,
    user?: { sub: string },
    ip = '203.0.113.7',
  ) =>
    createMock<ExecutionContext>({
      getClass: () => TestController,
      getHandler: () => TestController.prototype[handler] as any,
      switchToHttp: () => ({
        getRequest: () => ({ ip, headers: {}, user }),
        getResponse: () => ({ header: jest.fn() }),
      }),
    });

  const hit = async (context: ExecutionContext, times: number) => {
    for (let i = 0; i < times; i++) {
      await guard.canActivate(context);
    }
  };

  it('keys on the user, so users sharing an IP have separate limits', async () => {
    const alice = contextFor('expensive', { sub: 'auth0|alice' });
    const bob = contextFor('expensive', { sub: 'auth0|bob' });

    await hit(alice, 10);
    await expect(guard.canActivate(alice)).rejects.toBeInstanceOf(
      ThrottlerException,
    );
    // Same IP as alice, different user: unaffected.
    await expect(guard.canActivate(bob)).resolves.toBe(true);
  });

  it('applies the default per-route limit independently per route', async () => {
    const user = { sub: 'auth0|carol' };
    await hit(contextFor('routeA', user), DEFAULT_ROUTE_LIMIT.limit);

    await expect(
      guard.canActivate(contextFor('routeA', user)),
    ).rejects.toBeInstanceOf(ThrottlerException);
    await expect(guard.canActivate(contextFor('routeB', user))).resolves.toBe(
      true,
    );
  });

  it('caps a user across all routes combined', async () => {
    const user = { sub: 'auth0|dave' };
    // Spread the total over enough distinct routes that no single route
    // reaches its own limit; the per-route key uses the handler's name.
    const perRoute = DEFAULT_ROUTE_LIMIT.limit / 2;
    const routeCount = Math.ceil(USER_TOTAL_LIMIT.limit / perRoute);
    const contextForRoute = (i: number) => {
      const name = `route${i}`;
      const handler = { [name]: () => undefined }[name];
      return createMock<ExecutionContext>({
        getClass: () => TestController,
        getHandler: () => handler as any,
        switchToHttp: () => ({
          getRequest: () => ({ ip: '203.0.113.7', headers: {}, user }),
          getResponse: () => ({ header: jest.fn() }),
        }),
      });
    };

    let sent = 0;
    for (let i = 0; i < routeCount; i++) {
      const ctx = contextForRoute(i);
      const n = Math.min(perRoute, USER_TOTAL_LIMIT.limit - sent);
      await hit(ctx, n);
      sent += n;
    }

    // A route this user hasn't touched yet is still refused.
    await expect(
      guard.canActivate(contextForRoute(routeCount)),
    ).rejects.toBeInstanceOf(ThrottlerException);
    // Another user is unaffected.
    await expect(
      guard.canActivate(contextFor('routeA', { sub: 'auth0|frank' })),
    ).resolves.toBe(true);
  });

  it('applies the stricter limit to guessable routes', async () => {
    const ctx = contextFor('guessable', { sub: 'auth0|erin' });
    await hit(ctx, 10);
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      ThrottlerException,
    );
  });

  it('falls back to the IP when there is no user', async () => {
    await hit(contextFor('expensive', undefined, '198.51.100.1'), 10);
    await expect(
      guard.canActivate(contextFor('expensive', undefined, '198.51.100.1')),
    ).rejects.toBeInstanceOf(ThrottlerException);
    await expect(
      guard.canActivate(contextFor('expensive', undefined, '198.51.100.2')),
    ).resolves.toBe(true);
  });
});
