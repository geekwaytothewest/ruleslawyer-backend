import { stringify } from 'csv-stringify/sync';
import { csvFormulaSafeOptions, escapeCsvFormula } from './csv-safe';

describe('escapeCsvFormula', () => {
  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1'])(
    'prefixes %j with a quote',
    (value) => {
      expect(escapeCsvFormula(value)).toBe(`'${value}`);
    },
  );

  it.each(['', 'Ada', 'Catan', '1-2-3', 'a=b', "'already"])(
    'leaves %j alone',
    (value) => {
      expect(escapeCsvFormula(value)).toBe(value);
    },
  );
});

describe('csvFormulaSafeOptions', () => {
  it('escapes every string cell, leaving numbers and empties alone', () => {
    const csv = stringify(
      [['=HYPERLINK("http://evil","x")', 'ok', -5, null, '+1']],
      csvFormulaSafeOptions,
    );

    expect(csv).toBe(`"'=HYPERLINK(""http://evil"",""x"")",ok,-5,,'+1\n`);
  });
});
