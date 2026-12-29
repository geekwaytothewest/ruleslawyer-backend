import { PrismaClient } from '@prisma/client';
import * as webPush from 'web-push';
import { startTestDatabase } from '../../../test/test-database';
import { Context } from '../prisma/context';
import { MAX_SUBSCRIPTIONS_PER_USER, PushService } from './push.service';

jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
}));

const send = webPush.sendNotification as jest.Mock;
const keys = { p256dh: 'key', auth: 'secret' };
const endpoint = (name: string | number) =>
  `https://fcm.googleapis.com/fcm/send/${name}`;

describe('PushService on a database', () => {
  const env = process.env;
  let database: Awaited<ReturnType<typeof startTestDatabase>>;
  let prisma: PrismaClient;
  let ctx: Context;
  let service: PushService;
  let users: number[];

  beforeAll(async () => {
    database = await startTestDatabase();
    prisma = database.prisma;
    ctx = { prisma } as unknown as Context;
  }, 60_000);

  afterAll(() => database?.stop());

  beforeEach(async () => {
    process.env = {
      ...env,
      VAPID_SUBJECT: 'https://test.dev',
      VAPID_PUBLIC_KEY: 'public',
      VAPID_PRIVATE_KEY: 'private',
    };
    service = new PushService();
    send.mockReset().mockResolvedValue({ statusCode: 201 });

    await prisma.$executeRaw`TRUNCATE "User", "Organization" RESTART IDENTITY CASCADE`;
    users = [];
    for (const name of ['ada', 'bob', 'cy']) {
      const user = await prisma.user.create({
        data: { email: `${name}@test.dev` },
      });
      users.push(user.id);
    }
  });

  afterEach(() => {
    process.env = env;
  });

  const endpoints = async () =>
    (await prisma.pushSubscription.findMany({ orderBy: { id: 'asc' } })).map(
      (row) => [row.userId, row.endpoint],
    );

  describe('subscribing', () => {
    it('moves a browser to whoever subscribed there last', async () => {
      const [ada, bob] = users;
      await service.subscribe(ada, { endpoint: endpoint('x'), keys }, ctx);
      await service.subscribe(bob, { endpoint: endpoint('x'), keys }, ctx);

      expect(await endpoints()).toEqual([[bob, endpoint('x')]]);
    });

    it("drops the user's oldest browsers beyond the limit", async () => {
      const [ada, bob] = users;
      await service.subscribe(bob, { endpoint: endpoint('bob'), keys }, ctx);
      for (let i = 0; i < MAX_SUBSCRIPTIONS_PER_USER + 1; i++) {
        await service.subscribe(ada, { endpoint: endpoint(i), keys }, ctx);
      }

      const left = await endpoints();
      expect(left).toHaveLength(MAX_SUBSCRIPTIONS_PER_USER + 1);
      expect(left).toContainEqual([bob, endpoint('bob')]);
      expect(left).not.toContainEqual([ada, endpoint(0)]);
    });

    it('refuses endpoints that are not push services', async () => {
      await expect(
        service.subscribe(
          users[0],
          { endpoint: 'https://evil.dev', keys },
          ctx,
        ),
      ).rejects.toThrow('not a known push service');
      expect(await endpoints()).toEqual([]);
    });

    it("can't unsubscribe someone else's browser", async () => {
      const [ada, bob] = users;
      await service.subscribe(ada, { endpoint: endpoint('x'), keys }, ctx);

      await service.unsubscribe(bob, endpoint('x'), ctx);
      expect(await endpoints()).toHaveLength(1);

      await service.unsubscribe(ada, endpoint('x'), ctx);
      expect(await endpoints()).toEqual([]);
    });
  });

  describe('notifying winners', () => {
    /** Ada and Bob won a copy each; Cy won nothing. All are subscribed. */
    async function setUp({ certified = true } = {}) {
      const [ada, bob, cy] = users;
      const { id: organizationId } = await prisma.organization.create({
        data: { name: 'Org', ownerId: ada },
      });
      const { id: typeId } = await prisma.conventionType.create({
        data: { name: 'Type', organizationId },
      });
      const { id: conventionId } = await prisma.convention.create({
        data: {
          name: 'Con',
          organizationId,
          typeId,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2026-01-04'),
        },
      });
      const { id: collectionId } = await prisma.collection.create({
        data: { name: 'Prizes', organizationId, allowWinning: true },
      });

      const wins: { copyId: number; attendeeId: number }[] = [];
      for (const [i, userId] of [ada, bob, cy].entries()) {
        const attendee = await prisma.attendee.create({
          data: {
            conventionId,
            userId,
            badgeName: `B${i}`,
            badgeFirstName: `B${i}`,
            badgeLastName: 'Test',
            legalName: `B${i}`,
            badgeNumber: String(i),
            barcode: String(i),
          },
        });
        await service.subscribe(userId, { endpoint: endpoint(i), keys }, ctx);
        if (userId === cy) {
          continue;
        }
        const game = await prisma.game.create({
          data: { name: `Game ${i}`, organizationId },
        });
        const copy = await prisma.copy.create({
          data: {
            gameId: game.id,
            organizationId,
            collectionId,
            barcode: String(i),
            barcodeLabel: String(i),
            dateAdded: new Date('2026-01-01'),
          },
        });
        wins.push({ copyId: copy.id, attendeeId: attendee.id });
      }

      const draw = await prisma.draw.create({
        data: {
          collectionId,
          conventionId,
          drawnById: ada,
          certifiedAt: certified ? new Date() : null,
          wins: { createMany: { data: wins } },
        },
      });
      return draw.id;
    }

    it('tells each winner what they won, and nobody else', async () => {
      const drawId = await setUp();
      await service.notifyPrizeWinners(drawId, ctx);

      const sent = send.mock.calls.map(([subscription, payload]) => [
        subscription.endpoint,
        JSON.parse(payload).body,
      ]);
      expect(sent).toHaveLength(2);
      expect(sent).toEqual(
        expect.arrayContaining([
          [endpoint(0), 'Game 0 at Con'],
          [endpoint(1), 'Game 1 at Con'],
        ]),
      );
    });

    it('says nothing about a draw that is not certified', async () => {
      const drawId = await setUp({ certified: false });
      await service.notifyPrizeWinners(drawId, ctx);
      expect(send).not.toHaveBeenCalled();
    });

    it('forgets browsers that are gone, but not ones that failed', async () => {
      const drawId = await setUp();
      send.mockImplementation(async (subscription) => {
        throw Object.assign(new Error('refused'), {
          statusCode: subscription.endpoint === endpoint(0) ? 410 : 500,
        });
      });

      await expect(
        service.notifyPrizeWinners(drawId, ctx),
      ).resolves.toBeUndefined();
      expect((await endpoints()).map(([, url]) => url)).toEqual([
        endpoint(1),
        endpoint(2),
      ]);
    });

    it('does nothing when push is not set up', async () => {
      const drawId = await setUp();
      delete process.env.VAPID_PRIVATE_KEY;
      service = new PushService();

      await service.notifyPrizeWinners(drawId, ctx);
      expect(service.publicKey).toBeNull();
      expect(send).not.toHaveBeenCalled();
    });
  });
});
