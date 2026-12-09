import { Test, TestingModule } from '@nestjs/testing';
import { MockContext, createMockContext } from '../../services/prisma/context';
import { JwtStrategy, parseM2mClientUsers } from './jwt.strategy';
import { PrismaService } from '../../services/prisma/prisma.service';
import { UserService } from '../../services/user/user.service';
import { UnauthorizedException } from '@nestjs/common';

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
    it('should fail with unauthorized', async () => {
      expect(strategy.validate({})).rejects.toThrow(UnauthorizedException);
    });

    it('should do the needful', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue({
        id: 1,
        email: 'test@geekway.com',
        name: 'Test User',
        username: 'testuser',
        superAdmin: false,
        pronounsId: 1,
      });

      const payload = await strategy.validate({
        user_email: 'test@geekway.com',
      });

      expect(payload.user.email).toBe('test@geekway.com');
    });

    it('promotes the first user (empty table) to super admin', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(null);
      mockCtx.prisma.user.count.mockResolvedValue(0);

      mockCtx.prisma.user.create.mockResolvedValue({
        id: 1,
        email: 'test@geekway.com',
        name: 'Test User',
        username: 'testuser',
        superAdmin: false,
        pronounsId: 1,
      });

      mockCtx.prisma.user.update.mockResolvedValue({
        id: 1,
        email: 'test@geekway.com',
        name: 'Test User',
        username: 'testuser',
        superAdmin: true,
        pronounsId: 1,
      });

      const payloadReturn = await strategy.validate({
        user_email: 'test@geekway.com',
      });

      expect(payloadReturn.user.superAdmin).toBeTruthy();
    });

    it('does not promote a new user when the table is not empty', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(null);
      mockCtx.prisma.user.count.mockResolvedValue(1);
      mockCtx.prisma.user.create.mockResolvedValue({
        id: 2,
        email: 'test@geekway.com',
        name: 'Test User',
        username: 'testuser',
        superAdmin: false,
        pronounsId: 1,
      });

      const payload = await strategy.validate({
        user_email: 'test@geekway.com',
      });

      expect(payload.user.email).toBe('test@geekway.com');
      expect(payload.user.superAdmin).toBeFalsy();
      expect(mockCtx.prisma.user.update).not.toHaveBeenCalled();
    });

    // Guards treat m2mClientId as "app client"; a person's token must not be
    // able to claim it.
    it('drops an m2mClientId claim from a user token', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue({
        id: 1,
        email: 'test@geekway.com',
        superAdmin: false,
      } as any);

      const payload = await strategy.validate({
        user_email: 'test@geekway.com',
        m2mClientId: 'client-a',
      });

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
      name: 'P&W picker',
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
