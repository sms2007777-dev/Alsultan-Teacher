/** Escape formula-like text at export time; never alter saved source records. */
export function safeSpreadsheetCell<T>(value: T): T | string {
  if (typeof value !== 'string') return value;
  // Spreadsheet readers may ignore leading whitespace, controls and BOMs.
  return /^[\s\u0000-\u001f\u007f\ufeff]*[=+\-@]/u.test(value) || /^[\t\r\n]/u.test(value)
    ? `'${value}`
    : value;
}

export function safeSpreadsheetRows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, safeSpreadsheetCell(value)])));
}