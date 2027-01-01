import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { createMock } from '@golevelup/ts-jest';
import { JwtAuthGuard } from './auth.guard';
import { UserThrottlerGuard } from './user-throttler.guard';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;

  beforeEach(() => {
    guard = new JwtAuthGuard();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(guard).toBeDefined();
  });

  it('should allow OPTIONS requests without authentication', () => {
    const context = createMock<ExecutionContext>({
      switchToHttp: () => ({
        getRequest: () => ({ method: 'OPTIONS' }),
      }),
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('should defer to passport for non-OPTIONS requests', async () => {
    const context = createMock<ExecutionContext>({
      switchToHttp: () => ({
        getRequest: () => ({ method: 'GET', headers: {} }),
        getResponse: () => ({}),
      }),
    });

    // For non-OPTIONS requests the guard delegates to passport's AuthGuard
    // rather than short-circuiting to `true`. With no credentials passport
    // rejects, so the result is a rejected promise (not a synchronous `true`).
    const result = guard.canActivate(context);
    expect(result).not.toBe(true);
    await expect(Promise.resolve(result as any)).rejects.toBeDefined();
  });

  describe('rate limiting', () => {
    const getContext = () =>
      createMock<ExecutionContext>({
        switchToHttp: () => ({
          getRequest: () => ({ method: 'GET', headers: {} }),
          getResponse: () => ({}),
        }),
      });
    const passportCanActivate = () =>
      jest.spyOn(AuthGuard('gwJwt').prototype, 'canActivate');

    it('throttles after a successful authentication', async () => {
      const order: string[] = [];
      passportCanActivate().mockImplementation(async () => {
        order.push('auth');
        return true;
      });
      const throttler = createMock<UserThrottlerGuard>({
        canActivate: jest.fn(async () => {
          order.push('throttle');
          return true;
        }),
      });

      await expect(
        new JwtAuthGuard(throttler).canActivate(getContext()),
      ).resolves.toBe(true);
      expect(order).toEqual(['auth', 'throttle']);
    });

    it('does not throttle (or count) unauthenticated requests', async () => {
      passportCanActivate().mockRejectedValue(new UnauthorizedException());
      const throttler = createMock<UserThrottlerGuard>();

      await expect(
        new JwtAuthGuard(throttler).canActivate(getContext()),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(throttler.canActivate).not.toHaveBeenCalled();
    });

    it('refuses, without throttling, when passport returns false', async () => {
      passportCanActivate().mockResolvedValue(false);
      const throttler = createMock<UserThrottlerGuard>();

      await expect(
        new JwtAuthGuard(throttler).canActivate(getContext()),
      ).resolves.toBe(false);
      expect(throttler.canActivate).not.toHaveBeenCalled();
    });

    it('propagates the throttler rejection', async () => {
      passportCanActivate().mockResolvedValue(true);
      const throttler = createMock<UserThrottlerGuard>({
        canActivate: jest.fn().mockRejectedValue(new Error('429')),
      });

      await expect(
        new JwtAuthGuard(throttler).canActivate(getContext()),
      ).rejects.toThrow('429');
    });
  });
});
