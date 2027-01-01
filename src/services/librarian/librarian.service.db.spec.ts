import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { startTestDatabase } from '../../../test/test-database';
import { CheckOutModule } from '../../modules/check-out/check-out.module';
import { CheckOutService } from '../check-out/check-out.service';
import { Context } from '../prisma/context';
import { LibrarianService } from './librarian.service';

// The library desk's queries against a real Postgres, start to finish.
describe('LibrarianService queries', () => {
  let prisma: PrismaClient;
  let stop: (() => Promise<void>) | undefined;
  let ctx: Context;
  let service: LibrarianService;
  let conventionId: number;
  let otherConventionId: number;
  let user: { id: number };
  const lastBGGSync = new Date('2026-12-01T00:00:00Z');

  beforeAll(async () => {
    ({ prisma, stop } = await startTestDatabase());
    ctx = { prisma };

    const module = await Test.createTestingModule({
      imports: [CheckOutModule],
    }).compile();
    service = new LibrarianService(module.get(CheckOutService));

    user = await prisma.user.create({ data: { email: 'desk@test.dev' } });
    const { id: organizationId } = await prisma.organization.create({
      data: { name: 'Org', ownerId: user.id },
    });
    const { id: typeId } = await prisma.conventionType.create({
      data: { name: 'Type', organizationId },
    });
    const convention = (name: string) =>
      prisma.convention.create({
        data: {
          name,
          organizationId,
          typeId,
          startDate: new Date(),
          endDate: new Date(),
        },
      });
    conventionId = (await convention('Con')).id;
    otherConventionId = (await convention('Other')).id;

    const { id: collectionId } = await prisma.collection.create({
      data: {
        name: 'Main Library',
        organizationId,
        conventions: { create: { conventionId } },
      },
    });
    for (const [name, barcode] of [
      ['Azul', '42'],
      ['Brass & Birmingham', '43'],
    ]) {
      await prisma.copy.create({
        data: {
          organization: { connect: { id: organizationId } },
          collection: { connect: { id: collectionId } },
          game: { create: { name, organizationId, lastBGGSync } },
          dateAdded: new Date(),
          barcode,
          barcodeLabel: `L${barcode}`,
        },
      });
    }

    for (const [badgeNumber, lostBadge] of [
      ['101', false],
      ['102', true],
    ] as const) {
      await prisma.attendee.create({
        data: {
          conventionId,
          badgeNumber,
          lostBadge,
          barcode: `B${badgeNumber}`,
          badgeName: 'Ada',
          badgeFirstName: 'Ada',
          badgeLastName: 'Lovelace',
          legalName: 'Ada Lovelace',
        },
      });
    }
  }, 60_000);

  afterAll(async () => {
    await stop?.();
  });

  const names = (rows: { game: { name: string } }[]) =>
    rows.map((row) => row.game.name);

  it('searches by name, ID and barcode, at the convention only', async () => {
    const search = async (text: string, con = conventionId) =>
      names(await service.searchCopies(con, text, ctx));

    await expect(search('azu')).resolves.toEqual(['Azul']);
    await expect(search('Brass & Birm')).resolves.toEqual([
      'Brass & Birmingham',
    ]);
    await expect(search('L42')).resolves.toEqual(['Azul']);
    await expect(search('00043')).resolves.toEqual(['Brass & Birmingham']);
    await expect(search('&')).resolves.toEqual(['Brass & Birmingham']);
    await expect(search('azul', otherConventionId)).resolves.toEqual([]);
  });

  it('does not scan copies that are not at the convention', async () => {
    const con = otherConventionId;
    const loan = { badge: '101', overrideLimit: false };

    for (const code of ['42', '0042', 'L42']) {
      await expect(service.copy(con, code, ctx)).rejects.toThrow(
        'copy not found',
      );
      await expect(
        service.checkOut(con, code, loan, user, ctx),
      ).rejects.toThrow('copy not found');
      await expect(service.checkIn(con, code, ctx)).rejects.toThrow(
        'copy not found',
      );
    }
  });

  it('lends a copy, lists it, and takes it back', async () => {
    const lend = (code: string, badge: string, overrideLimit = false) =>
      service.checkOut(conventionId, code, { badge, overrideLimit }, user, ctx);

    const first = await lend('0042', '101');
    expect(first).toEqual({
      id: first.id,
      checkOut: expect.any(Date),
      checkIn: null,
      attendee: {
        id: expect.any(Number),
        badgeName: 'Ada',
        badgeNumber: '101',
      },
      copy: {
        id: expect.any(Number),
        barcodeLabel: 'L42',
        game: { id: expect.any(Number), name: 'Azul', lastBGGSync },
        collection: { id: expect.any(Number), name: 'Main Library' },
      },
    });
    await expect(service.copy(conventionId, 'L42', ctx)).resolves.toMatchObject(
      { checkOuts: [{ id: first.id, attendee: { badgeName: 'Ada' } }] },
    );

    await expect(lend('42', '101')).rejects.toThrow('already checked out');
    await expect(lend('43', '102')).rejects.toThrow('badge reported lost');
    await expect(lend('43', '999')).rejects.toThrow('attendee not found');
    await expect(lend('43', 'B101')).rejects.toThrow(
      'attendee already has a game checked out. Game: Azul, Barcode: L42',
    );
    const second = await lend('43', 'B101', true);

    const ids = (rows: { id: number }[]) => rows.map(({ id }) => id);
    expect(ids(await service.recentCheckOuts(conventionId, ctx))).toEqual([
      second.id,
      first.id,
    ]);
    expect(ids(await service.longestCheckOuts(conventionId, ctx))).toEqual([
      first.id,
      second.id,
    ]);
    await expect(
      service.recentCheckOuts(otherConventionId, ctx),
    ).resolves.toEqual([]);

    await expect(
      service.checkIn(conventionId, '0042', ctx),
    ).resolves.toMatchObject({ id: first.id, checkIn: expect.any(Date) });
    await expect(service.checkIn(conventionId, '42', ctx)).rejects.toThrow(
      'already checked in',
    );
    await expect(service.copy(conventionId, '42', ctx)).resolves.toMatchObject({
      checkOuts: [],
    });
    expect(ids(await service.recentCheckOuts(conventionId, ctx))).toEqual([
      second.id,
    ]);
  });
});
