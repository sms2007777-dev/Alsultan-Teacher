import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { readFileSync } from 'node:fs';
import { safeSpreadsheetCell, safeSpreadsheetRows } from './spreadsheet-security';

describe('spreadsheet export neutralization', () => {
  it.each(['=1+1', '+SUM(1,2)', '-1+2', '@SUM(1,2)', ' \t=1', '\ufeff=1', '\r=1', '\n=1', '\ttext', '\u0000=1'])('escapes %j', value => {
    expect(safeSpreadsheetCell(value)).toBe(`'${value}`);
  });
  it('preserves Arabic text, numbers, nulls and saved input', () => {
    const row = { name: 'محمد أحمد', score: 45, delta: -5, note: '=1+1', empty: null };
    const result = safeSpreadsheetRows([row])[0];
    expect(result).toEqual({ ...row, note: "'=1+1" });
    expect(row.note).toBe('=1+1');
    expect(safeSpreadsheetCell("'=1+1")).toBe("'=1+1");
  });
  it('keeps dangerous cells textual after workbook serialization', () => {
    const sheet = XLSX.utils.json_to_sheet(safeSpreadsheetRows([{ name: '=1+1', score: 45, note: '\t@SUM(1)' }]));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Report');
    const restored = XLSX.read(XLSX.write(book, { type: 'array', bookType: 'xlsx' }), { type: 'array' }).Sheets['Report'];
    expect(restored?.['A2']?.t).toBe('s');
    expect(restored?.['A2']?.f).toBeUndefined();
    expect(restored?.['A2']?.v).toBe("'=1+1");
    expect(restored?.['B2']?.v).toBe(45);
    expect(restored?.['C2']?.f).toBeUndefined();
  });
  it.each([
    '../components/school-participation-manager.tsx',
    '../routes/_authenticated/doc-requests.tsx',
    '../components/results-progress.tsx',
    '../components/curriculum-weekly.tsx',
  ])('guards selected workbook export in %s', file => {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    expect(source).toContain('XLSX.utils.json_to_sheet(safeSpreadsheetRows(');
  });
  it('guards the circular CSV before quoting cells', () => {
    const source = readFileSync(new URL('./circulars.ts', import.meta.url), 'utf8');
    expect(source).toContain('String(safeSpreadsheetCell(c)).replace');
  });
});