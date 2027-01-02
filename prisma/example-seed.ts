// Fills a database with fake example data: four organizations, each with a
// small and a large convention, a game library, and generated attendees. Each
// convention also ran the year before, with checkouts, Play and Win plays and
// prize draws, and one more convention is on right now.
//
//   npm run build && node dist/prisma/example-seed.js
//
// This is for local development; never run it against production. The data is
// generated from fixed random seeds, so running it again adds nothing new and
// leaves existing rows alone. The exceptions are games with no details, which
// get some, collections' prize types, which are set again, the admin's two door
// prizes, which they are given if they haven't won them, and the convention that
// is on now: once it is over, running this again moves it back to the present.
//
// The first person to sign in only becomes super admin if there are no users
// yet, and this script creates some. Set SEED_ADMIN_EMAIL to the email you sign
// in with, and that account will be the super admin who owns everything here.
import dotenv from 'dotenv';
import { expand } from 'dotenv-expand';
expand(dotenv.config());
import { Logger } from '@nestjs/common';
import { Convention, DrawType, Prisma, PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { DrawService } from '../src/services/draw/draw.service';
import { Context } from '../src/services/prisma/context';
import { generateRegistrationCode } from '../src/utils/registration-code';
import { BGG_TOP_GAMES } from './example-data/bgg-top-games';
import { FIRST_NAMES, LAST_NAMES } from './example-data/names';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

// The draw code logs every step it takes.
Logger.overrideLogger(['error', 'warn']);

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@example.com';
const GAMES_PER_COLLECTION = 500;
const BATCH_SIZE = 1000;
const PLAY_AND_WIN_COPIES_PER_GAME = 2;
const CHECKOUTS_PER_ATTENDEE = 2.5;
// The convention that is on now has only had a day of checkouts.
const CHECKOUTS_PER_ATTENDEE_SO_FAR = 1;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const ATTENDEE_RANGE = {
  small: [300, 500],
  large: [3000, 5000],
} as const;

// Barcodes are unique in an organization, so each of its collections needs its
// own range. The library's start at 1.
const PRIZES = {
  small: {
    playAndWin: { games: 50, firstBarcode: 10001 },
    doorPrizes: { games: 25, firstBarcode: 30001 },
  },
  large: {
    playAndWin: { games: 100, firstBarcode: 20001 },
    doorPrizes: { games: 50, firstBarcode: 40001 },
  },
  runningNow: {
    playAndWin: { games: 50, firstBarcode: 51001 },
    doorPrizes: { games: 25, firstBarcode: 52001 },
  },
} as const;
// The admin's checkouts at the convention that is on now, latest first.
const ADMIN_CHECKOUTS = [
  'out',
  'returned',
  'returned',
  'returned',
  'submitted',
  'submitted',
  'submitted',
] as const;
const RUNNING_NOW_LIBRARY = { games: 100, firstBarcode: 50001 };

// Accounts for trying out each role, which they have in every organization.
const ROLE_ACCOUNTS = [
  { email: 'librarian@example.com', name: 'Libby Librarian', librarian: true },
  { email: 'kiosk@example.com', name: 'Check-in Kiosk', kiosk: true },
  { email: 'readonly@example.com', name: 'Reed Only', readOnly: true },
  { email: 'geekguide1@example.com', name: 'Geek Guide 1', geekGuide: true },
  { email: 'geekguide2@example.com', name: 'Geek Guide 2', geekGuide: true },
  { email: 'geekguide3@example.com', name: 'Geek Guide 3', geekGuide: true },
];

// Accounts that have a badge at every convention: the first ones, in order.
const BADGE_ACCOUNT_EMAILS = [
  'attendee@example.com',
  'geekguide1@example.com',
  'geekguide2@example.com',
  'geekguide3@example.com',
];

// Where in the badge list the lost badges are. Not one of the first ones.
const LOST_BADGE_INDEXES = [20, 60, 100];

const ATTENDEE_PRONOUNS = [
  'he/him',
  'she/her',
  'they/them',
  'she/they',
  'he/they',
  'any',
  'all',
  'ask me',
];

// The badge export leaves pronouns blank for the row with id 4, so on an empty
// database "Prefer Not To Say" has to be the fourth one created.
const ALL_PRONOUNS = [
  ...ATTENDEE_PRONOUNS.slice(0, 3),
  'Prefer Not To Say',
  ...ATTENDEE_PRONOUNS.slice(3),
];

const DESCRIPTION_SENTENCES = [
  'Players take turns placing workers and collecting resources.',
  'Each round, everyone secretly picks a card and reveals it together.',
  'Trade with your neighbors, but watch what they are building.',
  'Plan ahead, because the board gets smaller every turn.',
  'The dice decide what you can do, and you decide when.',
  'Whoever has the most points when the deck runs out wins.',
];

interface ExampleConvention {
  size: keyof typeof ATTENDEE_RANGE;
  typeName: string;
  description: string;
  theme: string;
  startDate: string;
  endDate: string;
  /** Defaults to the type's name and the year. */
  name?: string;
  /** A cancelled convention didn't run the year before either. */
  cancelled?: boolean;
}

/**
 * How far along the prize draws are at an organization's past conventions, for
 * both Play and Win and door prizes:
 *
 * - entriesOpen: not drawn, and Play and Win plays can still be entered.
 * - ready: not drawn, but Play and Win is closed, so both can be.
 * - drawn: drawn but not certified.
 * - certified: final, with the copies awarded.
 */
type DrawState = 'entriesOpen' | 'ready' | 'drawn' | 'certified';

interface ExampleOrganization {
  name: string;
  collectionName: string;
  /** Whether the organization can sync its games with BoardGameGeek. */
  enableBggSupport: boolean;
  draws: DrawState;
  conventions: ExampleConvention[];
}

const ORGANIZATIONS: ExampleOrganization[] = [
  {
    name: 'Meeple Meridian',
    collectionName: 'Meridian Game Library',
    enableBggSupport: true,
    draws: 'certified',
    conventions: [
      {
        size: 'small',
        typeName: 'Meeple Meridian: Pocket Edition',
        description: 'A cozy winter weekend that fits in a small box.',
        theme: 'Small Box, Big Fun',
        startDate: '2027-01-15T16:00:00.000Z',
        endDate: '2027-01-17T23:00:00.000Z',
      },
      {
        size: 'large',
        typeName: 'Meeple Meridian: Deluxe Edition',
        description: 'The flagship event, with every stretch goal unlocked.',
        theme: 'Around the Board in Four Days',
        startDate: '2027-06-10T15:00:00.000Z',
        endDate: '2027-06-13T22:00:00.000Z',
      },
    ],
  },
  {
    name: 'Dicehaven',
    collectionName: 'The Haven Vault',
    enableBggSupport: true,
    draws: 'drawn',
    conventions: [
      {
        size: 'small',
        typeName: 'Dicehaven Short Rest',
        description: 'A quick breather between big adventures.',
        theme: 'Roll for Relaxation',
        startDate: '2027-02-19T16:00:00.000Z',
        endDate: '2027-02-21T23:00:00.000Z',
      },
      {
        size: 'large',
        typeName: 'Dicehaven Critical Mass',
        description: 'Thousands of gamers and even more dice.',
        theme: 'Natural Twenty-Seven',
        startDate: '2027-07-22T15:00:00.000Z',
        endDate: '2027-07-25T22:00:00.000Z',
      },
    ],
  },
  {
    name: 'Cardboard Cascade',
    collectionName: 'Cascade Lending Library',
    enableBggSupport: false,
    draws: 'ready',
    conventions: [
      {
        size: 'small',
        typeName: 'Cardboard Cascade Trickle',
        description: 'A gentle stream of games for a few hundred friends.',
        theme: 'Go With the Flow',
        startDate: '2027-03-12T16:00:00.000Z',
        endDate: '2027-03-14T23:00:00.000Z',
      },
      {
        size: 'large',
        typeName: 'Cardboard Cascade Deluge',
        description: 'A full flood of cardboard. Bring a bigger bag.',
        theme: 'Shuffle, Cut, Splash',
        startDate: '2027-09-16T15:00:00.000Z',
        endDate: '2027-09-19T22:00:00.000Z',
      },
      {
        size: 'small',
        typeName: 'Cardboard Cascade Drought',
        description: 'Called off when the river ran dry.',
        theme: 'Maybe Next Year',
        startDate: '2027-05-14T15:00:00.000Z',
        endDate: '2027-05-16T22:00:00.000Z',
        cancelled: true,
      },
    ],
  },
  {
    name: 'Turn Order Expo',
    collectionName: 'First Player Library',
    enableBggSupport: false,
    draws: 'entriesOpen',
    conventions: [
      {
        size: 'small',
        typeName: 'Turn Order Expo: Opening Move',
        description: 'A small gathering to start the season.',
        theme: 'You Go First',
        startDate: '2027-04-09T15:00:00.000Z',
        endDate: '2027-04-11T22:00:00.000Z',
      },
      {
        size: 'large',
        typeName: 'Turn Order Expo: Grand Endgame',
        description: 'The huge season finale where every point counts.',
        theme: 'One More Round',
        startDate: '2027-11-04T16:00:00.000Z',
        endDate: '2027-11-07T23:00:00.000Z',
      },
    ],
  },
];

// Which organization has the convention that is on now.
const RUNNING_NOW_ORGANIZATION = 'Meeple Meridian';

/** A convention that started a day ago and has three to go. */
function runningNowExample(): ExampleConvention {
  const hour = Math.floor(Date.now() / HOUR) * HOUR;
  const typeName = 'Meeple Meridian: Always On';

  return {
    size: 'small',
    typeName,
    name: typeName,
    description: 'The convention that never seems to end.',
    theme: 'Just One More Game',
    startDate: new Date(hour - DAY).toISOString(),
    endDate: new Date(hour + 3 * DAY).toISOString(),
  };
}

type Random = () => number;

/** A repeatable random number generator (mulberry32) seeded from a string. */
function createRandom(seed: string): Random {
  let state = 0;
  for (const char of seed) {
    state = (Math.imul(state, 31) + char.charCodeAt(0)) | 0;
  }

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A random integer from min to max, including both. */
function randomInt(random: Random, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

function pick<T>(random: Random, items: readonly T[]): T {
  return items[randomInt(random, 0, items.length - 1)];
}

function sample<T>(random: Random, items: readonly T[], count: number): T[] {
  const pool = [...items];
  for (let i = 0; i < count; i++) {
    const j = randomInt(random, i, pool.length - 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

/** Creates any missing pronouns and returns the id for each one. */
async function seedPronouns(): Promise<Map<string, number>> {
  const ids = new Map<string, number>();

  for (const pronouns of ALL_PRONOUNS) {
    // Match regardless of case, as the app does, so "They/Them" is reused.
    const row =
      (await prisma.pronouns.findFirst({
        where: { pronouns: { equals: pronouns, mode: 'insensitive' } },
        orderBy: { id: 'asc' },
      })) ?? (await prisma.pronouns.create({ data: { pronouns } }));
    ids.set(pronouns, row.id);
  }

  return ids;
}

async function seedUser(
  email: string,
  name: string,
  {
    superAdmin = false,
    pronounsId,
  }: Partial<Prisma.UserUncheckedCreateInput> = {},
) {
  return prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name, superAdmin, pronounsId },
  });
}

/** Creates a collection with the same number of copies of each game. */
async function seedCollection(
  organizationId: number,
  name: string,
  {
    gameCount,
    copiesPerGame = 1,
    firstBarcode = 1,
    prizeType,
  }: {
    gameCount: number;
    copiesPerGame?: number;
    firstBarcode?: number;
    /** Set for collections whose copies can be won. */
    prizeType?: DrawType;
  },
) {
  const collection = await prisma.collection.upsert({
    where: { organizationId_name: { organizationId, name } },
    // Collections seeded before prize types existed were all migrated to Play
    // and Win, which would stop the door prizes from being drawn.
    update: { prizeType },
    create: {
      organizationId,
      name,
      public: true,
      allowWinning: prizeType !== undefined,
      prizeType,
    },
  });

  const games = sample(createRandom(name), BGG_TOP_GAMES, gameCount);

  await prisma.game.createMany({
    data: games.map(([bggId, gameName, yearPublished, bggRank, bggRating]) => ({
      organizationId,
      bggId,
      name: gameName,
      yearPublished,
      bggRank,
      bggRating,
    })),
    skipDuplicates: true,
  });

  const gameRows = await prisma.game.findMany({
    where: { organizationId, name: { in: games.map((game) => game[1]) } },
    select: { id: true, name: true },
  });
  const gameIds = new Map(gameRows.map((game) => [game.name, game.id]));

  await prisma.copy.createMany({
    data: Array.from({ length: gameCount * copiesPerGame }, (_, index) => {
      const [, gameName] = games[Math.floor(index / copiesPerGame)];
      const barcodeLabel = String(firstBarcode + index).padStart(5, '0');
      return {
        organizationId,
        collectionId: collection.id,
        gameId: gameIds.get(gameName)!,
        dateAdded: new Date('2025-12-01T12:00:00.000Z'),
        barcodeLabel,
        barcode: `*${barcodeLabel}*`,
        winnable: collection.allowWinning,
        // One in a hundred has been retired.
        ...(index % 100 === 99 && {
          dateRetired: new Date('2025-12-15T12:00:00.000Z'),
          comments: 'Missing pieces',
        }),
      };
    }),
    skipDuplicates: true,
  });

  return collection;
}

/**
 * Makes up details for the games that have none. A game gets the same ones in
 * every organization. Syncing with BoardGameGeek replaces them.
 */
async function seedGameDetails(organizationId: number) {
  const games = await prisma.game.findMany({
    where: {
      organizationId,
      bggId: { in: BGG_TOP_GAMES.map(([bggId]) => bggId) },
      lastBGGSync: null,
      minPlayers: null,
      maxPlayers: null,
      minTime: null,
      maxTime: null,
      minAge: null,
      weight: null,
      shortDescription: null,
      longDescription: null,
    },
    select: { id: true, bggId: true, name: true },
  });

  const updates = games.map(({ id, bggId, name }) => {
    const random = createRandom(`game ${bggId}`);
    const minPlayers = randomInt(random, 1, 3);
    const minTime = 15 * randomInt(random, 1, 8);
    const shortDescription = `Made-up example details for ${name}.`;

    return prisma.game.update({
      where: { id },
      data: {
        minPlayers,
        maxPlayers: minPlayers + randomInt(random, 1, 5),
        minTime,
        maxTime: minTime + 15 * randomInt(random, 0, 6),
        minAge: randomInt(random, 6, 14),
        weight: randomInt(random, 100, 450) / 100,
        shortDescription,
        // About as long as BoardGameGeek's.
        longDescription: [
          shortDescription,
          ...Array.from({ length: 18 }, () =>
            pick(random, DESCRIPTION_SENTENCES),
          ),
        ].join(' '),
      },
      select: { id: true },
    });
  });
  for (let i = 0; i < updates.length; i += BATCH_SIZE) {
    await prisma.$transaction(updates.slice(i, i + BATCH_SIZE));
  }
}

/** Ids of rows that every organization shares, by name. */
interface Lookups {
  badgeTypeIds: Map<string, number>;
  pronounIds: Map<string, number>;
}

/** Mostly regular attendees, whatever the convention. */
function badgeTypeName(index: number): string {
  if (index % 25 === 24) {
    return 'Patron';
  }
  return index % 40 === 39 ? 'Exhibitor' : 'Attendee';
}

function generateAttendees(
  random: Random,
  count: number,
  convention: { id: number; typeId: number; startDate: Date },
  { badgeTypeIds, pronounIds }: Lookups,
  isCheckedIn: (index: number) => boolean,
): Prisma.AttendeeCreateManyInput[] {
  const usedNames = new Set<string>();
  // Same badge number format as the Tabletop.Events import.
  const badgePrefix = `${convention.startDate.getUTCFullYear() % 100}${convention.typeId}`;

  return Array.from({ length: count }, (_, index) => {
    let firstName: string;
    let lastName: string;
    let fullName: string;
    do {
      firstName = pick(random, FIRST_NAMES);
      lastName = pick(random, LAST_NAMES);
      fullName = `${firstName} ${lastName}`;
    } while (usedNames.has(fullName));
    usedNames.add(fullName);

    const badgeNumber = badgePrefix + String(index + 1).padStart(4, '0');
    const badgeType = badgeTypeName(index);

    return {
      conventionId: convention.id,
      badgeName: fullName,
      badgeFirstName: firstName,
      badgeLastName: lastName,
      legalName: fullName,
      email: `${firstName}.${lastName}@example.com`.toLowerCase(),
      badgeNumber,
      barcode: `*${badgeNumber}*`,
      badgeTypeId: badgeTypeIds.get(badgeType),
      // As in the Tabletop.Events import.
      merch: badgeType === 'Patron' ? 'Patron' : '',
      pronounsId: pronounIds.get(pick(random, ATTENDEE_PRONOUNS)),
      registrationCode: generateRegistrationCode(),
      checkedIn: isCheckedIn(index),
    };
  });
}

/**
 * The convention a year earlier, on the same days of the week. It has the same
 * attendees, as they are generated from its type's name.
 */
function previousEdition(example: ExampleConvention): ExampleConvention {
  const yearBefore = (date: string) =>
    new Date(Date.parse(date) - 364 * DAY).toISOString();

  return {
    ...example,
    startDate: yearBefore(example.startDate),
    endDate: yearBefore(example.endDate),
  };
}

function conventionName(example: ExampleConvention): string {
  return example.name ?? `${example.typeName} ${example.startDate.slice(0, 4)}`;
}

/**
 * Checkouts for a convention so far, in time order. Those that would be returned
 * after now are still out, which is none if the convention is over. No copy or
 * attendee is in two of them at once. As in the app, a checkout outside Play and
 * Win has no play to enter, so it is already submitted. Some Play and Win plays
 * were never entered.
 */
function generateCheckOuts(
  random: Random,
  convention: { startDate: Date; endDate: Date },
  attendees: { id: number }[],
  copies: { id: number; collection: { allowWinning: boolean } }[],
): Prisma.CheckOutCreateManyInput[] {
  const now = Date.now();
  const isOver = convention.endDate.getTime() <= now;
  const start = convention.startDate.getTime();
  // The longest checkout is 3.5 hours, so they are all back by the end.
  const lastCheckOut = isOver
    ? convention.endDate.getTime() - 210 * MINUTE
    : now - MINUTE;
  const perAttendee = isOver
    ? CHECKOUTS_PER_ATTENDEE
    : CHECKOUTS_PER_ATTENDEE_SO_FAR;
  const times = Array.from(
    { length: Math.round(attendees.length * perAttendee) },
    () => randomInt(random, start, lastCheckOut),
  ).sort((a, b) => a - b);

  const copyBusyUntil = new Map<number, number>();
  const attendeeBusyUntil = new Map<number, number>();
  const pickFree = <T extends { id: number }>(
    items: T[],
    busyUntil: Map<number, number>,
    time: number,
  ) => {
    const free = items.filter(({ id }) => (busyUntil.get(id) ?? 0) < time);
    return free.length ? pick(random, free) : undefined;
  };

  const checkOuts: Prisma.CheckOutCreateManyInput[] = [];
  for (const time of times) {
    const copy = pickFree(copies, copyBusyUntil, time);
    const attendee = pickFree(attendees, attendeeBusyUntil, time);
    if (!copy || !attendee) {
      continue;
    }

    const checkIn = time + randomInt(random, 30 * MINUTE, 210 * MINUTE);
    copyBusyUntil.set(copy.id, checkIn);
    attendeeBusyUntil.set(attendee.id, checkIn);
    const isOut = checkIn > now;
    checkOuts.push({
      attendeeId: attendee.id,
      copyId: copy.id,
      checkOut: new Date(time),
      checkIn: isOut ? null : new Date(checkIn),
      // A play can't be submitted until the game is back.
      submitted: !copy.collection.allowWinning || (!isOut && random() < 0.8),
    });
  }
  return checkOuts;
}

/** Two to four players for a play, the borrower first. */
function generatePlayers(
  random: Random,
  checkOut: { id: number; attendeeId: number },
  attendees: { id: number }[],
  attendeeIndexes: Map<number, number>,
): Prisma.PlayerCreateManyInput[] {
  const borrower = attendeeIndexes.get(checkOut.attendeeId)!;

  // People play with the same few others, rather than anyone at the convention.
  return Array.from({ length: randomInt(random, 2, 4) }, (_, i) => ({
    checkOutId: checkOut.id,
    attendeeId: attendees[(borrower + i * 7) % attendees.length].id,
    rating: random() < 0.1 ? null : randomInt(random, 1, 5),
    wantToWin: random() < 0.7,
  }));
}

/**
 * Makes some badges ineligible for prizes, and replaces a few lost ones the way
 * the app does: the person moves to a new badge, and the old one is marked.
 */
async function seedUnusualBadges(
  tx: Prisma.TransactionClient,
  conventionId: number,
) {
  const badges = await tx.attendee.findMany({
    where: { conventionId },
    orderBy: { badgeNumber: 'asc' },
  });

  await tx.attendee.updateMany({
    where: {
      id: { in: badges.filter((_, i) => i % 50 === 49).map(({ id }) => id) },
    },
    data: { eligibleForPrizes: false },
  });

  const highestBadgeNumber = Number(badges[badges.length - 1].badgeNumber);
  for (const [i, index] of LOST_BADGE_INDEXES.entries()) {
    const { id, ...lost } = badges[index];
    const badgeNumber = String(highestBadgeNumber + 1 + i);

    await tx.attendee.update({
      where: { id },
      data: {
        badgeLastName: `${lost.badgeLastName} (Lost Badge)`,
        badgeName: `${lost.badgeName} (Lost Badge)`,
        eligibleForPrizes: false,
        lostBadge: true,
        userId: null,
        email: null,
        tteBadgeNumber: null,
      },
    });
    await tx.attendee.create({
      data: {
        ...lost,
        badgeNumber,
        barcode: `*${badgeNumber}*`,
        tteBadgeNumber: null,
        tteBadgeId: null,
        registrationCode: generateRegistrationCode(),
      },
    });
  }
}

/**
 * Adds checkouts and plays to a convention, from the given collections, along
 * with its unusual badges. Does nothing if it has checkouts already.
 */
async function seedPlays(convention: Convention, collectionIds: number[]) {
  const existing = await prisma.checkOut.findFirst({
    where: { attendee: { conventionId: convention.id } },
    select: { id: true },
  });
  if (existing) {
    console.log(`  ${convention.name}: already has checkouts`);
    return;
  }

  const copies = await prisma.copy.findMany({
    where: { collectionId: { in: collectionIds }, dateRetired: null },
    select: { id: true, collection: { select: { allowWinning: true } } },
    orderBy: { barcodeLabel: 'asc' },
  });
  const playAndWinCopyIds = new Set(
    copies.filter((copy) => copy.collection.allowWinning).map(({ id }) => id),
  );
  const random = createRandom(`${convention.name} plays`);

  // All or nothing, so that a run that fails partway can be repeated.
  const counts = await prisma.$transaction(
    async (tx) => {
      await seedUnusualBadges(tx, convention.id);

      const attendees = await tx.attendee.findMany({
        where: {
          conventionId: convention.id,
          checkedIn: true,
          lostBadge: false,
        },
        select: { id: true },
        orderBy: { badgeNumber: 'asc' },
      });
      const attendeeIndexes = new Map(attendees.map(({ id }, i) => [id, i]));
      const checkOuts = generateCheckOuts(
        random,
        convention,
        attendees,
        copies,
      );
      let playCount = 0;

      for (let i = 0; i < checkOuts.length; i += BATCH_SIZE) {
        const created = await tx.checkOut.createManyAndReturn({
          data: checkOuts.slice(i, i + BATCH_SIZE),
          select: { id: true, attendeeId: true, copyId: true, submitted: true },
        });
        const plays = created.filter(
          ({ copyId, submitted }) =>
            submitted && copyId !== null && playAndWinCopyIds.has(copyId),
        );
        await tx.player.createMany({
          data: plays.flatMap((play) =>
            generatePlayers(random, play, attendees, attendeeIndexes),
          ),
        });
        playCount += plays.length;
      }

      return {
        checkOuts: checkOuts.length,
        out: checkOuts.filter(({ checkIn }) => !checkIn).length,
        plays: playCount,
      };
    },
    { timeout: 120_000 },
  );

  console.log(
    `  ${convention.name}: ${counts.checkOuts} checkouts (${counts.out} still out), ${counts.plays} plays`,
  );
}

/**
 * Runs a past convention's draws with the app's own code, which picks winners
 * at random, then backdates them. Skips collections that have been drawn.
 */
async function seedDraws(
  convention: Convention,
  state: DrawState,
  collections: { id: number; type: DrawType }[],
  drawnById: number,
  certifiedById: number,
  { redrawPlayAndWin = false } = {},
) {
  if (state !== 'drawn' && state !== 'certified') {
    return;
  }

  const ctx: Context = { prisma };
  const drawService = new DrawService();
  const after = (minutes: number) =>
    new Date(convention.endDate.getTime() + minutes * MINUTE);

  for (const { id: collectionId, type } of collections) {
    if (await prisma.draw.findFirst({ where: { collectionId } })) {
      continue;
    }

    const scope = { conventionId: convention.id, collectionId };
    if (type === DrawType.PLAY_AND_WIN) {
      await prisma.convention.update({
        where: { id: convention.id },
        data: { playAndWinOpen: false },
      });
    }

    let draw = await drawService.draw(scope, { type }, drawnById, ctx);
    await prisma.draw.update({
      where: { id: draw.id },
      data: { drawnAt: after(0) },
    });

    if (type === DrawType.PLAY_AND_WIN && redrawPlayAndWin) {
      const voidedId = draw.id;
      draw = await drawService.redraw(
        scope,
        { drawId: voidedId, reason: 'A late play had not been entered yet' },
        { type },
        drawnById,
        ctx,
      );
      await prisma.draw.update({
        where: { id: voidedId },
        data: { voidedAt: after(10) },
      });
      await prisma.draw.update({
        where: { id: draw.id },
        data: { drawnAt: after(10) },
      });
    }

    if (state === 'certified') {
      await drawService.certify(scope, draw.id, certifiedById, ctx);
      await prisma.draw.update({
        where: { id: draw.id },
        data: { certifiedAt: after(30) },
      });
    }
    console.log(
      `  ${convention.name}: ${type} ${state}, ${draw.wins.length} winners`,
    );
  }
}

/** Gives the accounts that attend every convention a badge at this one. */
async function seedBadgeAccounts(
  conventionId: number,
  users: { id: number; email: string }[],
) {
  const badges = await prisma.attendee.findMany({
    where: { conventionId },
    select: { id: true, userId: true },
    orderBy: { badgeNumber: 'asc' },
    take: users.length,
  });

  for (const [i, { id: userId, email }] of users.entries()) {
    const hasBadge = await prisma.attendee.findFirst({
      where: { conventionId, userId },
    });
    if (!hasBadge && badges[i].userId === null) {
      await prisma.attendee.update({
        where: { id: badges[i].id },
        data: { userId, email },
      });
    }
  }

  await prisma.userConventionPermissions.createMany({
    data: users.map(({ id: userId }) => ({
      userId,
      conventionId,
      admin: false,
      geekGuide: false,
      attendee: true,
    })),
    skipDuplicates: true,
  });
}

/** Adds a checked-in badge for the admin, after a convention's other ones. */
async function createAdminBadge(
  tx: Prisma.TransactionClient,
  conventionId: number,
  admin: { id: number; email: string },
  badgeTypeIds: Map<string, number>,
) {
  const last = await tx.attendee.findFirstOrThrow({
    where: { conventionId },
    orderBy: { badgeNumber: 'desc' },
  });
  const badgeNumber = String(Number(last.badgeNumber) + 1);

  return tx.attendee.create({
    data: {
      conventionId,
      userId: admin.id,
      email: admin.email,
      badgeName: 'Admin User',
      badgeFirstName: 'Admin',
      badgeLastName: 'User',
      legalName: 'Admin User',
      badgeNumber,
      barcode: `*${badgeNumber}*`,
      badgeTypeId: badgeTypeIds.get('Attendee'),
      registrationCode: generateRegistrationCode(),
      checkedIn: true,
    },
    select: { id: true },
  });
}

/**
 * Makes sure the admin is a winner in a collection's door prize draw, giving
 * them a badge if they have none. They take the place of one of the winners, as
 * any checked-in badge can win any door prize. If the draw is certified, they get
 * that winner's copy too. Does nothing if the draw isn't in the given state.
 */
async function seedAdminDoorPrize(
  convention: Convention,
  collectionId: number,
  state: 'drawn' | 'certified',
  admin: { id: number; email: string },
  badgeTypeIds: Map<string, number>,
) {
  const conventionId = convention.id;

  const added = await prisma.$transaction(async (tx) => {
    const draw = await tx.draw.findFirst({
      where: {
        conventionId,
        collectionId,
        type: DrawType.DOOR_PRIZES,
        voidedAt: null,
        certifiedAt: state === 'certified' ? { not: null } : null,
      },
      select: {
        wins: {
          select: {
            id: true,
            copyId: true,
            attendee: { select: { userId: true } },
          },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (
      !draw?.wins.length ||
      draw.wins.some(({ attendee }) => attendee.userId === admin.id)
    ) {
      return false;
    }

    const badge =
      (await tx.attendee.findFirst({
        where: { conventionId, userId: admin.id },
        select: { id: true },
      })) ?? (await createAdminBadge(tx, conventionId, admin, badgeTypeIds));
    await tx.drawWin.update({
      where: { id: draw.wins[0].id },
      data: { attendeeId: badge.id },
    });
    if (state === 'certified') {
      await tx.copy.update({
        where: { id: draw.wins[0].copyId },
        data: { winnerId: badge.id },
      });
    }
    return true;
  });

  if (added) {
    console.log(`  ${convention.name}: the admin won a door prize (${state})`);
  }
}

/**
 * Gives the admin a badge at the convention that is on now, with Play and Win
 * games in each state: one still out, some returned with no play entered yet,
 * and some with one. Does nothing if their badge has checkouts already.
 */
async function seedAdminCheckOuts(
  convention: Convention,
  collectionId: number,
  admin: { id: number; email: string },
  badgeTypeIds: Map<string, number>,
) {
  const conventionId = convention.id;
  const random = createRandom(`${convention.name} admin`);
  const now = Date.now();

  // All or nothing, so that a run that fails partway can be repeated.
  const added = await prisma.$transaction(
    async (tx) => {
      let badge = await tx.attendee.findFirst({
        where: { conventionId, userId: admin.id },
        select: { id: true, _count: { select: { checkOuts: true } } },
      });
      if (badge?._count.checkOuts) {
        return false;
      }
      if (!badge) {
        const { id } = await createAdminBadge(
          tx,
          conventionId,
          admin,
          badgeTypeIds,
        );
        badge = { id, _count: { checkOuts: 0 } };
      }

      const attendees = await tx.attendee.findMany({
        where: { conventionId, checkedIn: true, lostBadge: false },
        select: { id: true },
        orderBy: { badgeNumber: 'asc' },
      });
      const attendeeIndexes = new Map(attendees.map(({ id }, i) => [id, i]));
      const gameIds: number[] = [];

      // One after another, as a badge can only have one game out at a time.
      for (const [i, state] of ADMIN_CHECKOUTS.entries()) {
        const checkOut = new Date(now - 30 * MINUTE - i * 2 * HOUR);
        const checkIn =
          state === 'out' ? null : new Date(checkOut.getTime() + 90 * MINUTE);
        // A different game each time, in a copy nobody else had then.
        const copies = await tx.copy.findMany({
          where: {
            collectionId,
            dateRetired: null,
            gameId: { notIn: gameIds },
            checkOuts: {
              none: {
                ...(checkIn && { checkOut: { lt: checkIn } }),
                OR: [{ checkIn: null }, { checkIn: { gt: checkOut } }],
              },
            },
          },
          select: { id: true, gameId: true },
          orderBy: { barcodeLabel: 'asc' },
        });
        const copy = pick(random, copies);
        gameIds.push(copy.gameId);

        const created = await tx.checkOut.create({
          data: {
            attendeeId: badge.id,
            copyId: copy.id,
            checkOut,
            checkIn,
            submitted: state === 'submitted',
          },
        });
        if (state === 'submitted') {
          await tx.player.createMany({
            data: generatePlayers(random, created, attendees, attendeeIndexes),
          });
        }
      }
      return true;
    },
    { timeout: 120_000 },
  );

  console.log(
    `  ${convention.name}: ${added ? `${ADMIN_CHECKOUTS.length} checkouts for the admin` : 'the admin already has checkouts'}`,
  );
}

/**
 * If the convention that should be on now is over, moves it back to the
 * present. Its checkouts move too, so that the latest thing to happen was just
 * now and nothing is in the future. They only involve its own collections, so
 * this can't change the order of a copy's checkouts.
 */
async function refreshRunningConvention(
  convention: Convention,
  example: ExampleConvention,
) {
  if (convention.endDate.getTime() > Date.now()) {
    return convention;
  }

  const [refreshed] = await prisma.$transaction([
    prisma.convention.update({
      where: { id: convention.id },
      data: { startDate: example.startDate, endDate: example.endDate },
    }),
    prisma.$executeRaw`
      WITH theirs AS (
        SELECT co."id", GREATEST(co."checkOut", co."checkIn") AS latest
        FROM "CheckOut" AS co
        JOIN "Attendee" AS a ON a."id" = co."attendeeId"
        WHERE a."conventionId" = ${convention.id}
      ), shift AS (
        SELECT (now() AT TIME ZONE 'UTC') - max(latest) AS by FROM theirs
      )
      UPDATE "CheckOut" AS co
      SET "checkOut" = co."checkOut" + shift.by,
          "checkIn" = co."checkIn" + shift.by
      FROM theirs, shift
      WHERE co."id" = theirs."id"`,
  ]);
  console.log(`  ${convention.name}: moved to the present`);

  return refreshed;
}

/** The prizes for one convention. A collection can only be drawn at one. */
async function seedPrizeCollections(
  organizationId: number,
  name: string,
  { playAndWin, doorPrizes }: (typeof PRIZES)[keyof typeof PRIZES],
) {
  return {
    playAndWin: await seedCollection(organizationId, `${name} Play and Win`, {
      gameCount: playAndWin.games,
      copiesPerGame: PLAY_AND_WIN_COPIES_PER_GAME,
      firstBarcode: playAndWin.firstBarcode,
      prizeType: DrawType.PLAY_AND_WIN,
    }),
    doorPrizes: await seedCollection(organizationId, `${name} Door Prizes`, {
      gameCount: doorPrizes.games,
      firstBarcode: doorPrizes.firstBarcode,
      prizeType: DrawType.DOOR_PRIZES,
    }),
  };
}

async function seedConvention(
  organizationId: number,
  collectionIds: number[],
  adminIds: number[],
  badgeUsers: { id: number; email: string }[],
  lookups: Lookups,
  example: ExampleConvention,
  {
    playAndWinOpen = true,
    isCheckedIn = () => false,
  }: {
    playAndWinOpen?: boolean;
    isCheckedIn?: (index: number) => boolean;
  } = {},
) {
  const type = await prisma.conventionType.upsert({
    where: {
      name_organizationId: { name: example.typeName, organizationId },
    },
    update: {},
    create: {
      name: example.typeName,
      description: example.description,
      organizationId,
    },
  });

  const random = createRandom(example.typeName);
  const [min, max] = ATTENDEE_RANGE[example.size];
  const attendeeCount = randomInt(random, min, max);
  const annual = example.startDate.slice(0, 4);
  const name = conventionName(example);

  const convention = await prisma.convention.upsert({
    where: { name_organizationId: { name, organizationId } },
    update: {},
    create: {
      name,
      organizationId,
      typeId: type.id,
      theme: example.theme,
      // A convention with a name of its own isn't an annual one.
      annual: example.name ? '' : annual,
      size: attendeeCount,
      cancelled: example.cancelled,
      playAndWinOpen,
      startDate: example.startDate,
      endDate: example.endDate,
      users: {
        createMany: {
          data: adminIds.map((userId) => ({
            userId,
            admin: true,
            geekGuide: false,
            attendee: false,
          })),
        },
      },
    },
  });

  await prisma.conventionCollections.createMany({
    data: collectionIds.map((collectionId) => ({
      conventionId: convention.id,
      collectionId,
    })),
    skipDuplicates: true,
  });

  if (
    !(await prisma.registrationDate.count({
      where: { conventionId: convention.id },
    }))
  ) {
    const before = (days: number) =>
      new Date(convention.startDate.getTime() - days * DAY);
    await prisma.registrationDate.createMany({
      data: [
        { name: 'Early Bird', startDate: before(180), endDate: before(90) },
        { name: 'Regular', startDate: before(90), endDate: before(7) },
      ].map((window) => ({ ...window, conventionId: convention.id })),
    });
  }

  const attendees = generateAttendees(
    random,
    attendeeCount,
    convention,
    lookups,
    isCheckedIn,
  );
  for (let i = 0; i < attendees.length; i += BATCH_SIZE) {
    await prisma.attendee.createMany({
      data: attendees.slice(i, i + BATCH_SIZE),
      skipDuplicates: true,
    });
  }

  await seedBadgeAccounts(convention.id, badgeUsers);

  console.log(`  ${name}: ${attendeeCount} attendees`);

  return convention;
}

/** The convention that is on now, with its own library and games out. */
async function seedRunningConvention(
  organizationId: number,
  admin: { id: number; email: string },
  adminIds: number[],
  badgeUsers: { id: number; email: string }[],
  lookups: Lookups,
) {
  const example = runningNowExample();
  const name = conventionName(example);
  const library = await seedCollection(organizationId, `${name} Library`, {
    gameCount: RUNNING_NOW_LIBRARY.games,
    firstBarcode: RUNNING_NOW_LIBRARY.firstBarcode,
  });
  const { playAndWin, doorPrizes } = await seedPrizeCollections(
    organizationId,
    name,
    PRIZES.runningNow,
  );

  // Badge numbers start with the year, so once this has moved into another
  // year, seeding its attendees again would add them all twice.
  const existing = await prisma.convention.findFirst({
    where: { name, organizationId, attendees: { some: {} } },
  });
  const convention = existing
    ? await refreshRunningConvention(existing, example)
    : await seedConvention(
        organizationId,
        [library.id, playAndWin.id, doorPrizes.id],
        adminIds,
        badgeUsers,
        lookups,
        example,
        // A fifth of them haven't arrived yet.
        { isCheckedIn: (index) => index % 5 !== 4 },
      );
  await seedPlays(convention, [library.id, playAndWin.id]);
  await seedAdminCheckOuts(
    convention,
    playAndWin.id,
    admin,
    lookups.badgeTypeIds,
  );
}

async function main() {
  const pronounIds = await seedPronouns();
  const pronounsId = pronounIds.get('they/them');
  const admin = await seedUser(ADMIN_EMAIL, 'Admin User', {
    superAdmin: true,
    pronounsId,
  });
  const coAdmin = await seedUser('coadmin@example.com', 'Co Admin', {
    superAdmin: true,
    pronounsId,
  });
  const adminIds = [admin.id, coAdmin.id];

  const users = [await seedUser('attendee@example.com', 'Example Attendee')];
  for (const { email, name } of ROLE_ACCOUNTS) {
    users.push(await seedUser(email, name));
  }
  const userByEmail = new Map(users.map((user) => [user.email, user]));
  const badgeUsers = BADGE_ACCOUNT_EMAILS.map((email) =>
    userByEmail.get(email)!,
  );

  const badgeTypeIds = new Map<string, number>();
  for (const name of ['Attendee', 'Patron', 'Exhibitor']) {
    const { id } = await prisma.badgeType.upsert({
      where: { name },
      update: {},
      create: { name },
    });
    badgeTypeIds.set(name, id);
  }
  const lookups = { badgeTypeIds, pronounIds };

  for (const example of ORGANIZATIONS) {
    console.log(example.name);

    const organization = await prisma.organization.upsert({
      where: { name: example.name },
      update: {},
      create: {
        name: example.name,
        ownerId: admin.id,
        enableBggSupport: example.enableBggSupport,
        users: {
          create: {
            userId: coAdmin.id,
            admin: true,
            geekGuide: false,
            readOnly: false,
          },
        },
      },
    });
    await prisma.userOrganizationPermissions.createMany({
      data: ROLE_ACCOUNTS.map((account) => ({
        userId: userByEmail.get(account.email)!.id,
        organizationId: organization.id,
        admin: false,
        librarian: account.librarian ?? false,
        kiosk: account.kiosk ?? false,
        readOnly: account.readOnly ?? false,
        geekGuide: account.geekGuide ?? false,
      })),
      skipDuplicates: true,
    });

    const library = await seedCollection(
      organization.id,
      example.collectionName,
      { gameCount: GAMES_PER_COLLECTION },
    );

    for (const upcoming of example.conventions) {
      await seedConvention(
        organization.id,
        [library.id],
        adminIds,
        badgeUsers,
        lookups,
        upcoming,
      );
      if (upcoming.cancelled) {
        continue;
      }

      const previous = previousEdition(upcoming);
      const { playAndWin, doorPrizes } = await seedPrizeCollections(
        organization.id,
        conventionName(previous),
        PRIZES[upcoming.size],
      );
      const convention = await seedConvention(
        organization.id,
        [library.id, playAndWin.id, doorPrizes.id],
        adminIds,
        badgeUsers,
        lookups,
        previous,
        {
          playAndWinOpen: example.draws === 'entriesOpen',
          isCheckedIn: () => true,
        },
      );
      await seedPlays(convention, [library.id, playAndWin.id]);
      await seedDraws(
        convention,
        example.draws,
        [
          { id: playAndWin.id, type: DrawType.PLAY_AND_WIN },
          { id: doorPrizes.id, type: DrawType.DOOR_PRIZES },
        ],
        admin.id,
        coAdmin.id,
        // One of them has a voided draw in its history.
        {
          redrawPlayAndWin:
            example.draws === 'drawn' && upcoming.size === 'large',
        },
      );

      // The admin has already won one prize, and wins another once its draw is
      // certified, to try out what a winner sees.
      if (
        upcoming.size === 'small' &&
        (example.draws === 'drawn' || example.draws === 'certified')
      ) {
        await seedAdminDoorPrize(
          convention,
          doorPrizes.id,
          example.draws,
          admin,
          badgeTypeIds,
        );
      }
    }

    if (example.name === RUNNING_NOW_ORGANIZATION) {
      await seedRunningConvention(
        organization.id,
        admin,
        adminIds,
        badgeUsers,
        lookups,
      );
    }
    await seedGameDetails(organization.id);
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
