// Fills a database with fake example data: four organizations, each with a
// small and a large convention, a game library, and generated attendees.
//
//   npm run build && node dist/prisma/example-seed.js
//
// This is for local development; never run it against production. The data is
// generated from fixed random seeds, so running it again adds nothing new and
// leaves existing rows alone.
//
// The first person to sign in only becomes super admin if there are no users
// yet, and this script creates some. Set SEED_ADMIN_EMAIL to the email you sign
// in with, and that account will be the super admin who owns everything here.
import dotenv from 'dotenv';
import { expand } from 'dotenv-expand';
expand(dotenv.config());
import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { generateRegistrationCode } from '../src/utils/registration-code';
import { BGG_TOP_GAMES } from './example-data/bgg-top-games';
import { FIRST_NAMES, LAST_NAMES } from './example-data/names';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@example.com';
const GAMES_PER_COLLECTION = 500;
const BATCH_SIZE = 1000;

const ATTENDEE_RANGE = {
  small: [300, 500],
  large: [3000, 5000],
} as const;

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

interface ExampleConvention {
  size: keyof typeof ATTENDEE_RANGE;
  typeName: string;
  description: string;
  theme: string;
  startDate: string;
  endDate: string;
}

interface ExampleOrganization {
  name: string;
  collectionName: string;
  /** Whether the organization can sync its games with BoardGameGeek. */
  enableBggSupport: boolean;
  conventions: ExampleConvention[];
}

const ORGANIZATIONS: ExampleOrganization[] = [
  {
    name: 'Meeple Meridian',
    collectionName: 'Meridian Game Library',
    enableBggSupport: true,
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
    ],
  },
  {
    name: 'Turn Order Expo',
    collectionName: 'First Player Library',
    enableBggSupport: false,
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

async function seedUser(email: string, name: string, pronounsId?: number) {
  return prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name, superAdmin: true, pronounsId },
  });
}

/** Creates the organization's one collection, with one copy of each game. */
async function seedCollection(organizationId: number, name: string) {
  const collection = await prisma.collection.upsert({
    where: { organizationId_name: { organizationId, name } },
    update: {},
    create: { organizationId, name, public: true },
  });

  const games = sample(createRandom(name), BGG_TOP_GAMES, GAMES_PER_COLLECTION);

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
    data: games.map(([, gameName], index) => {
      const barcodeLabel = String(index + 1).padStart(5, '0');
      return {
        organizationId,
        collectionId: collection.id,
        gameId: gameIds.get(gameName)!,
        dateAdded: new Date('2026-12-01T12:00:00.000Z'),
        barcodeLabel,
        barcode: `*${barcodeLabel}*`,
        winnable: collection.allowWinning,
      };
    }),
    skipDuplicates: true,
  });

  return collection;
}

function generateAttendees(
  random: Random,
  count: number,
  convention: { id: number; typeId: number; startDate: Date },
  badgeTypeId: number,
  pronounIds: Map<string, number>,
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

    return {
      conventionId: convention.id,
      badgeName: fullName,
      badgeFirstName: firstName,
      badgeLastName: lastName,
      legalName: fullName,
      email: `${firstName}.${lastName}@example.com`.toLowerCase(),
      badgeNumber,
      barcode: `*${badgeNumber}*`,
      badgeTypeId,
      pronounsId: pronounIds.get(pick(random, ATTENDEE_PRONOUNS)),
      registrationCode: generateRegistrationCode(),
    };
  });
}

async function seedConvention(
  organizationId: number,
  collectionId: number,
  adminIds: number[],
  badgeTypeId: number,
  pronounIds: Map<string, number>,
  example: ExampleConvention,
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
  const name = `${example.typeName} ${annual}`;

  const convention = await prisma.convention.upsert({
    where: { name_organizationId: { name, organizationId } },
    update: {},
    create: {
      name,
      organizationId,
      typeId: type.id,
      theme: example.theme,
      annual,
      size: attendeeCount,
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

  await prisma.conventionCollections.upsert({
    where: {
      conventionId_collectionId: { conventionId: convention.id, collectionId },
    },
    update: {},
    create: { conventionId: convention.id, collectionId },
  });

  const attendees = generateAttendees(
    random,
    attendeeCount,
    convention,
    badgeTypeId,
    pronounIds,
  );
  for (let i = 0; i < attendees.length; i += BATCH_SIZE) {
    await prisma.attendee.createMany({
      data: attendees.slice(i, i + BATCH_SIZE),
      skipDuplicates: true,
    });
  }

  console.log(`  ${name}: ${attendeeCount} attendees`);
}

async function main() {
  const pronounIds = await seedPronouns();
  const theyThem = pronounIds.get('they/them');
  const admin = await seedUser(ADMIN_EMAIL, 'Admin User', theyThem);
  const coAdmin = await seedUser('coadmin@example.com', 'Co Admin', theyThem);

  const badgeType = await prisma.badgeType.upsert({
    where: { name: 'Attendee' },
    update: {},
    create: { name: 'Attendee' },
  });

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

    const collection = await seedCollection(
      organization.id,
      example.collectionName,
    );

    for (const convention of example.conventions) {
      await seedConvention(
        organization.id,
        collection.id,
        [admin.id, coAdmin.id],
        badgeType.id,
        pronounIds,
        convention,
      );
    }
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
