import { Prisma } from '@prisma/client';
import { attendeeLogIds, changedFields, loggableError } from './attendee-log';

describe('attendee-log', () => {
  describe('attendeeLogIds', () => {
    it('keeps only identifiers from a create input', () => {
      expect(
        attendeeLogIds({
          badgeNumber: '101',
          tteBadgeNumber: 101,
          legalName: 'Ada Lovelace',
          email: 'ada@example.com',
          registrationCode: 'REGCODE123',
          convention: { connect: { id: 2 } },
        }),
      ).toBe('conventionId=2, badgeNumber=101, tteBadgeNumber=101');
    });

    it('reads compound unique keys', () => {
      expect(
        attendeeLogIds({
          conventionId_badgeNumber: { conventionId: 2, badgeNumber: '101' },
        }),
      ).toBe('conventionId=2, badgeNumber=101');
      expect(
        attendeeLogIds({
          conventionId_barcode: { conventionId: 2, barcode: '*00101*' },
        }),
      ).toBe('conventionId=2, barcode=*00101*');
    });

    it('keeps a null userId but drops nested objects', () => {
      expect(attendeeLogIds({ id: 4, userId: null })).toBe('id=4, userId=null');
      expect(attendeeLogIds({ id: { in: [1, 2] } })).toBe('no ids');
    });

    it('handles inputs with no identifiers', () => {
      expect(attendeeLogIds({ registrationCode: 'REGCODE123' })).toBe('no ids');
      expect(attendeeLogIds(undefined)).toBe('no ids');
    });
  });

  describe('changedFields', () => {
    it('lists field names without values', () => {
      expect(changedFields({ legalName: 'Ada Lovelace', email: 'a@b.c' })).toBe(
        'legalName,email',
      );
      expect(changedFields({})).toBe('none');
      expect(changedFields(undefined)).toBe('none');
    });
  });

  describe('loggableError', () => {
    it("drops a validation error's message, which echoes the arguments", () => {
      const ex = new Prisma.PrismaClientValidationError(
        'Invalid invocation: { email: "ada@example.com" }',
        { clientVersion: 'test' },
      );

      expect(loggableError(ex)).toBe('PrismaClientValidationError');
    });

    it('keeps the code of a known request error', () => {
      const ex = new Prisma.PrismaClientKnownRequestError('Unique failed', {
        code: 'P2002',
        clientVersion: 'test',
      });

      expect(loggableError(ex)).toBe('PrismaClientKnownRequestError P2002');
    });

    it('passes other errors through', () => {
      expect(loggableError(new Error('db error'))).toBe('Error: db error');
    });
  });
});
