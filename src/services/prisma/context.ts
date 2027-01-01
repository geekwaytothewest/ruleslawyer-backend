import { PrismaClient } from '@prisma/client';
import { mockDeep, DeepMockProxy } from 'jest-mock-extended';

export type Context = {
  prisma: PrismaClient;
};

export type MockContext = {
  prisma: DeepMockProxy<PrismaClient>;
};

export const createMockContext = (): MockContext => {
  const prisma = mockDeep<PrismaClient>();
  // Raw queries find nothing unless a test says otherwise.
  prisma.$queryRaw.mockResolvedValue([]);
  return { prisma };
};
