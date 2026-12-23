import { truncateToMinute, withMinuteStartEnd } from './minute-date';

describe('truncateToMinute', () => {
  it('drops seconds and milliseconds from an ISO string', () => {
    expect(truncateToMinute('2027-06-03T14:30:47.123Z')).toEqual(
      new Date('2027-06-03T14:30:00.000Z'),
    );
  });

  it('keeps the instant of a string with an offset', () => {
    expect(truncateToMinute('2027-06-03T09:30:47.123-05:00')).toEqual(
      new Date('2027-06-03T14:30:00.000Z'),
    );
  });

  it('drops seconds and milliseconds from a Date without changing it', () => {
    const input = new Date('2027-06-03T14:30:47.123Z');

    expect(truncateToMinute(input)).toEqual(
      new Date('2027-06-03T14:30:00.000Z'),
    );
    expect(input.toISOString()).toBe('2027-06-03T14:30:47.123Z');
  });

  it('returns an invalid date string unchanged', () => {
    expect(truncateToMinute('not a date')).toBe('not a date');
  });
});

describe('withMinuteStartEnd', () => {
  it('truncates startDate and endDate and keeps the other fields', () => {
    expect(
      withMinuteStartEnd({
        name: 'Geekway',
        startDate: '2027-06-03T14:30:47.123Z',
        endDate: new Date('2027-06-06T18:00:59.999Z'),
      }),
    ).toEqual({
      name: 'Geekway',
      startDate: new Date('2027-06-03T14:30:00.000Z'),
      endDate: new Date('2027-06-06T18:00:00.000Z'),
    });
  });

  it('truncates a set operation', () => {
    expect(
      withMinuteStartEnd({
        startDate: { set: '2027-06-03T14:30:47.123Z' },
      }),
    ).toEqual({ startDate: { set: new Date('2027-06-03T14:30:00.000Z') } });
  });

  it('leaves out dates that are not present', () => {
    const result = withMinuteStartEnd({ name: 'Geekway' } as {
      name: string;
      startDate?: string;
    });

    expect(result).toEqual({ name: 'Geekway' });
    expect('startDate' in result).toBe(false);
    expect('endDate' in result).toBe(false);
  });
});
