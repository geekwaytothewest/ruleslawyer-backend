import { Test, TestingModule } from '@nestjs/testing';
import { UserGuard } from './user.guard';
import { UserService } from '../../services/user/user.service';
import { ExecutionContext } from '@nestjs/common';
import { createMock } from '@golevelup/ts-jest';

describe('UserGuard', () => {
  let guard: UserGuard;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [],
      providers: [UserGuard, UserService],
    }).compile();

    guard = module.get<UserGuard>(UserGuard);
  });

  it('should be defined', () => {
    expect(guard).toBeDefined();
  });

  it('should return true with auth', () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 1, superAdmin: false },
        },
        params: {
          id: 1,
        },
      }),
    });

    const authed = guard.canActivate(context);

    expect(authed).toBeTruthy();
  });

  it('should return true with superadmin auth', () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 2, superAdmin: true },
        },
        params: {
          id: 1,
        },
      }),
    });

    const authed = guard.canActivate(context);

    expect(authed).toBeTruthy();
  });

  it('should return false with bad auth', () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 2, superAdmin: false },
        },
        params: {
          id: 1,
        },
      }),
    });

    const authed = guard.canActivate(context);

    expect(authed).toBeFalsy();
  });

  it.each([
    ['allows', "the signed-in user's", 'me@test.dev', true],
    ['refuses', "someone else's", 'other@test.dev', false],
  ])('%s %s email as :id', (_, __, id, allowed) => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: { user: { id: 2, email: 'me@test.dev', superAdmin: false } },
        params: { id },
      }),
    });

    expect(guard.canActivate(context)).toBe(allowed);
  });

  // "me" is the signed-in user; the guard swaps in their id for the handler.
  it('allows "me" and rewrites :id to the signed-in user\'s id', () => {
    const request = {
      user: { user: { id: 2, superAdmin: false } },
      params: { id: 'me' },
    };
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => request,
    });

    expect(guard.canActivate(context)).toBeTruthy();
    expect(request.params.id).toBe('2');
  });

  it('refuses "me" with no signed-in user, leaving :id alone', () => {
    const request = { user: {}, params: { id: 'me' } };
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => request,
    });

    expect(guard.canActivate(context)).toBeFalsy();
    expect(request.params.id).toBe('me');
  });
});
