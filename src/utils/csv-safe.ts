import type { Options } from 'csv-stringify';

// Characters that make Excel / Sheets / LibreOffice treat a cell as a formula
// (or a DDE payload). Tab and CR are included per OWASP's CSV injection
// guidance because some spreadsheet apps strip them and then evaluate.
const FORMULA_TRIGGERS = new Set(['=', '+', '-', '@', '\t', '\r']);

/**
 * Neutralizes spreadsheet formula injection in a single cell value by
 * prefixing a leading formula trigger with a single quote, which spreadsheets
 * treat as "this is text". Values that don't start with a trigger are returned
 * unchanged.
 */
export function escapeCsvFormula(value: string): string {
  return value.length > 0 && FORMULA_TRIGGERS.has(value[0])
    ? `'${value}`
    : value;
}

/**
 * csv-stringify options that escape every string cell. Spread into the options
 * of any export containing user- or import-supplied text (badge names, game
 * names, merch, etc.).
 */
export const csvFormulaSafeOptions: Options = {
  cast: { string: escapeCsvFormula },
};
