import ExcelJS from 'exceljs';
import { COLUMNS } from '../import/read-workbook.js';
import type { Expected, Row } from './generate.js';

export function toWorkbook(rows: Row[]): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('providers');
  sheet.addRow([...COLUMNS]);
  for (const row of rows) sheet.addRow(COLUMNS.map((column) => row[column]));
  sheet.getColumn(COLUMNS.indexOf('last_verified') + 1).numFmt = 'yyyy-mm-dd';
  return workbook;
}

export function summarize(rows: Row[], expected: Expected[], path: string): string {
  const valid = rows.slice(0, rows.length - expected.length);
  const countBy = (column: 'city' | 'type') => {
    const counts = new Map<string, number>();
    for (const row of valid) counts.set(String(row[column]), (counts.get(String(row[column])) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]).map(([name, n]) => `  ${name}: ${n}`);
  };
  const vets = valid.filter((r) => r.type === 'vet');
  const allDay = vets.filter((r) => r.is_24h === 'yes').length;
  return [
    `Valid rows: ${valid.length}`,
    'Per city:',
    ...countBy('city'),
    'Per type:',
    ...countBy('type'),
    `24-hour vets: ${allDay} of ${vets.length} (${vets.length ? Math.round((100 * allDay) / vets.length) : 0}%)`,
    `Broken rows: ${expected.length}`,
    `Output: ${path}`,
  ].join('\n');
}
