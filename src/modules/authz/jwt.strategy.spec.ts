import { Test, TestingModule } from '@nestjs/testing';
import { MockContext, createMockContext } from '../../services/prisma/context';
import { JwtStrategy, parseM2mClientUsers } from './jwt.strategy';
import { PrismaService } from '../../services/prisma/prisma.service';
import { UserService } from '../../services/user/user.service';
import { UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;
  let mockCtx: MockContext;

  beforeEach(async () => {
    mockCtx = createMockContext();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [],
      providers: [JwtStrategy, PrismaService, UserService],
    }).compile();

    strategy = module.get<JwtStrategy>(JwtStrategy);
    strategy.ctx = mockCtx;
  });

  it('should be defined', () => {
    expect(strategy).toBeDefined();
  });

  describe('validate', () => {
    const SUB = 'auth0|abc123';
    const EMAIL = 'test@geekway.com';
    const token = (over: Record<string, unknown> = {}) => ({
      sub: SUB,
      user_email: EMAIL,
      user_name: 'Test User',
      ...over,
    });
    const account = (over: Record<string, unknown> = {}) => ({
      id: 1,
      email: EMAIL,
      auth0Sub: null,
      name: 'Test User',
      username: 'testuser',
      superAdmin: false,
      pronounsId: 1,
      ...over,
    });

    it('rejects a token with no sub or no email', async () => {
      await expect(strategy.validate({})).rejects.toThrow(
        UnauthorizedException,
      );
      await expect(
        strategy.validate(token({ sub: undefined })),
      ).rejects.toThrow(UnauthorizedException);
      await expect(
        strategy.validate(token({ user_email: undefined })),
      ).rejects.toThrow(UnauthorizedException);
      expect(mockCtx.prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it('finds the account by sub, whatever its email, and saves the new one', async () => {
      const user = account({ email: 'old@geekway.com' });
      mockCtx.prisma.user.findUnique.mockResolvedValue(user);
      const updated = account();
      mockCtx.prisma.user.update.mockResolvedValue(updated);

      const payload = await strategy.validate(token());

      expect(mockCtx.prisma.user.findUnique).toHaveBeenCalledTimes(1);
      expect(mockCtx.prisma.user.findUnique).toHaveBeenCalledWith({
        where: { auth0Sub: SUB },
      });
      expect(mockCtx.prisma.user.update).toHaveBeenCalledTimes(1);
      expect(mockCtx.prisma.user.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { email: EMAIL },
      });
      expect(payload.user).toBe(updated);
      expect(mockCtx.prisma.user.updateMany).not.toHaveBeenCalled();
      expect(mockCtx.prisma.user.create).not.toHaveBeenCalled();
    });

    it('claims an unbound account with the email, binding the sub', async () => {
      const invited = account();
      mockCtx.prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(invited);
      mockCtx.prisma.user.updateMany.mockResolvedValue({ count: 1 });

      const payload = await strategy.validate(token());

      expect(mockCtx.prisma.user.findUnique).toHaveBeenNthCalledWith(2, {
        where: { email: EMAIL },
      });
      expect(mockCtx.prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 1, auth0Sub: null },
        data: { auth0Sub: SUB },
      });
      expect(payload.user).toBe(invited);
      expect(mockCtx.prisma.user.create).not.toHaveBeenCalled();
    });

    // A first page load sends several requests at once; only one binds.
    it('signs in when a concurrent request bound this sub first', async () => {
      const invited = account();
      const bound = account({ auth0Sub: SUB });
      mockCtx.prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(invited)
        .mockResolvedValueOnce(bound);
      mockCtx.prisma.user.updateMany.mockResolvedValue({ count: 0 });

      const payload = await strategy.validate(token());

      expect(mockCtx.prisma.user.findUnique).toHaveBeenNthCalledWith(3, {
        where: { auth0Sub: SUB },
      });
      expect(payload.user).toBe(bound);
    });

    // An email match alone must not hand over an account another Auth0
    // identity already signs in as.
    it('refuses an email whose account is bound to a different sub', async () => {
      mockCtx.prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(account({ auth0Sub: 'google-oauth2|999' }))
        .mockResolvedValueOnce(null);
      mockCtx.prisma.user.updateMany.mockResolvedValue({ count: 0 });

      await expect(strategy.validate(token())).rejects.toThrow(
        UnauthorizedException,
      );
      expect(mockCtx.prisma.user.create).not.toHaveBeenCalled();
    });

    it('creates a new account bound to the sub', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(null);
      mockCtx.prisma.user.count.mockResolvedValue(1);
      mockCtx.prisma.user.create.mockResolvedValue(
        account({ id: 2, auth0Sub: SUB }),
      );

      const payload = await strategy.validate(token());

      expect(mockCtx.prisma.user.create).toHaveBeenCalledWith({
        data: { email: EMAIL, name: 'Test User', auth0Sub: SUB },
      });
      expect(payload.user.id).toBe(2);
      expect(payload.user.superAdmin).toBeFalsy();
      expect(mockCtx.prisma.user.update).not.toHaveBeenCalled();
    });

    it('promotes the first user (empty table) to super admin', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(null);
      mockCtx.prisma.user.count.mockResolvedValue(0);
      mockCtx.prisma.user.create.mockResolvedValue(account({ auth0Sub: SUB }));
      mockCtx.prisma.user.update.mockResolvedValue(
        account({ auth0Sub: SUB, superAdmin: true }),
      );

      const payload = await strategy.validate(token());

      expect(mockCtx.prisma.user.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { superAdmin: true },
      });
      expect(payload.user.superAdmin).toBeTruthy();
    });

    it('signs in when a concurrent request created the account first', async () => {
      const created = account({ id: 3, auth0Sub: SUB });
      mockCtx.prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(created);
      mockCtx.prisma.user.count.mockResolvedValue(1);
      mockCtx.prisma.user.create.mockRejectedValue(new Error('P2002'));

      const payload = await strategy.validate(token());

      expect(payload.user).toBe(created);
    });

    it('rethrows a failed create when nothing holds the sub', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(null);
      mockCtx.prisma.user.count.mockResolvedValue(1);
      mockCtx.prisma.user.create.mockRejectedValue(new Error('db down'));

      await expect(strategy.validate(token())).rejects.toThrow('db down');
    });

    describe('profile sync', () => {
      const taken = () =>
        new Prisma.PrismaClientKnownRequestError('taken', {
          code: 'P2002',
          clientVersion: 'test',
        });
      // Behaves like the row: updates merge, except fields listed as taken.
      const stored = (row: any, takenFields: string[] = []) => {
        mockCtx.prisma.user.findUnique.mockResolvedValue(row);
        mockCtx.prisma.user.update.mockImplementation((({ data }: any) => {
          if (Object.keys(data).some((k) => takenFields.includes(k))) {
            return Promise.reject(taken());
          }
          row = { ...row, ...data };
          return Promise.resolve(row);
        }) as any);
      };
      const old = () =>
        account({
          auth0Sub: SUB,
          name: null,
          email: 'old@geekway.com',
          username: null,
        });

      it('saves a changed name, email and username', async () => {
        stored(old());

        const payload = await strategy.validate(
          token({ user_username: 'peach' }),
        );

        expect(payload.user).toMatchObject({
          id: 1,
          name: 'Test User',
          email: EMAIL,
          username: 'peach',
        });
      });

      it('writes nothing when all three match', async () => {
        stored(account({ auth0Sub: SUB }));

        await strategy.validate(token({ user_username: 'testuser' }));

        expect(mockCtx.prisma.user.update).not.toHaveBeenCalled();
      });

      it.each([undefined, null, ''])(
        'keeps the stored name and username when the claims are %p',
        async (claim) => {
          stored(account({ auth0Sub: SUB }));

          await strategy.validate(
            token({ user_name: claim, user_username: claim }),
          );

          expect(mockCtx.prisma.user.update).not.toHaveBeenCalled();
        },
      );

      it.each([
        ['email', { name: 'Test User', username: 'peach' }],
        ['username', { name: 'Test User', email: EMAIL }],
      ])(
        'signs in and saves the rest when another account has the %s',
        async (field, saved) => {
          stored(old(), [field]);

          const payload = await strategy.validate(
            token({ user_username: 'peach' }),
          );

          expect(payload.user).toEqual({ ...old(), ...saved });
        },
      );

      it('rethrows other save errors', async () => {
        stored(old());
        mockCtx.prisma.user.update.mockRejectedValue(new Error('db down'));

        await expect(strategy.validate(token())).rejects.toThrow('db down');
      });
    });

    // Guards treat m2mClientId as "app client"; a person's token must not be
    // able to claim it.
    it('drops an m2mClientId claim from a user token', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(
        account({ auth0Sub: SUB }),
      );

      const payload = await strategy.validate(
        token({ m2mClientId: 'client-a' }),
      );

      expect(payload.m2mClientId).toBeUndefined();
    });
  });

  describe('parseM2mClientUsers', () => {
    it('maps client ids to emails and skips malformed entries', () => {
      const clients = parseM2mClientUsers(
        ' client-a = picker@example.com ,bad,=x@y.com,c=d=e@f.com,,b=b@example.com',
      );

      expect([...clients]).toEqual([
        ['client-a', 'picker@example.com'],
        ['b', 'b@example.com'],
      ]);
    });

    it('returns an empty map when unset', () => {
      expect(parseM2mClientUsers(undefined).size).toBe(0);
    });
  });

  describe('validate (machine-to-machine tokens)', () => {
    const serviceUser = {
      id: 5,
      email: 'picker@example.com',
      name: 'Play and Win picker',
      username: null,
      superAdmin: false,
      pronounsId: null,
    };

    beforeEach(() => {
      strategy.m2mClientUsers = parseM2mClientUsers(
        'client-a=picker@example.com',
      );
    });

    // Regression: the Auth0 credentials-exchange Action copied an email from
    // the token request into user_email, so any client secret could act as
    // any user.
    it('ignores user_email and acts as the mapped account', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(serviceUser as any);

      const payload = await strategy.validate({
        gty: 'client-credentials',
        azp: 'client-a',
        sub: 'client-a@clients',
        user_email: 'admin@example.com',
      });

      expect(mockCtx.prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'picker@example.com' },
      });
      expect(payload.user).toBe(serviceUser);
      expect(payload.user_email).toBe('picker@example.com');
      expect(payload.m2mClientId).toBe('client-a');
    });

    it('recognises an M2M token by its @clients subject alone', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(serviceUser as any);

      const payload = await strategy.validate({
        sub: 'client-a@clients',
        user_email: 'admin@example.com',
      });

      expect(payload.user).toBe(serviceUser);
    });

    it('rejects a client that is not listed', async () => {
      await expect(
        strategy.validate({
          gty: 'client-credentials',
          azp: 'client-b',
          sub: 'client-b@clients',
          user_email: 'picker@example.com',
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(mockCtx.prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it('rejects, without creating a user, when the mapped account does not exist', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(null);
      mockCtx.prisma.user.count.mockResolvedValue(0);

      await expect(
        strategy.validate({ gty: 'client-credentials', azp: 'client-a' }),
      ).rejects.toThrow(UnauthorizedException);
      expect(mockCtx.prisma.user.create).not.toHaveBeenCalled();
      expect(mockCtx.prisma.user.update).not.toHaveBeenCalled();
    });

    it('rejects a client mapped to a super admin', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue({
        ...serviceUser,
        superAdmin: true,
      } as any);

      await expect(
        strategy.validate({ gty: 'client-credentials', azp: 'client-a' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
