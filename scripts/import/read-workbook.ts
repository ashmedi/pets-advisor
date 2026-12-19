import ExcelJS from 'exceljs';

export const COLUMNS = [
  'id', 'type', 'name', 'country', 'city', 'street_address', 'postal_code', 'region',
  'latitude', 'longitude', 'timezone', 'phone', 'email', 'website', 'profile_url', 'booking_url',
  'species', 'specialties', 'services', 'home_visits', 'service_area', 'languages', 'is_24h',
  'accepts_emergencies', 'hours_mon', 'hours_tue', 'hours_wed', 'hours_thu', 'hours_fri',
  'hours_sat', 'hours_sun', 'hours_notes', 'last_verified',
] as const;

export type Column = (typeof COLUMNS)[number];

export interface SheetRow {
  /** Spreadsheet row number (header = row 1). */
  rowNumber: number;
  cells: Record<Column, string | null>;
}

export interface Sheet {
  rows: SheetRow[];
  extraColumns: string[];
}

/** Converts any exceljs cell value to trimmed plain text; empty becomes null. */
export function cellToText(value: unknown): string | null {
  const text = rawText(value).trim();
  return text === '' ? null : text;
}

function rawText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value !== 'object') return String(value);
  const v = value as Record<string, unknown>;
  if (Array.isArray(v.richText)) return v.richText.map((part: { text: string }) => part.text).join('');
  if ('hyperlink' in v) return rawText(v.text);
  if ('formula' in v || 'sharedFormula' in v) return rawText(v.result);
  if ('error' in v) return String(v.error);
  return '';
}

export async function readWorkbook(file: string): Promise<Sheet> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  return readSheet(workbook);
}

export function readSheet(workbook: ExcelJS.Workbook): Sheet {
  const sheet = workbook.worksheets.find((ws) => ws.name === 'providers');
  if (!sheet) throw new Error('The workbook has no sheet named "providers".');

  const positions = new Map<string, number>();
  const extraColumns: string[] = [];
  const repeated: string[] = [];
  sheet.getRow(1).eachCell((cell, col) => {
    const name = cellToText(cell.value);
    if (name === null) return;
    if (!(COLUMNS as readonly string[]).includes(name)) extraColumns.push(name);
    else if (positions.has(name)) repeated.push(name);
    else positions.set(name, col);
  });

  const missing = COLUMNS.filter((c) => !positions.has(c));
  if (missing.length > 0) throw new Error(`Missing columns in "providers": ${missing.join(', ')}`);
  if (repeated.length > 0) throw new Error(`Columns appear more than once in "providers": ${repeated.join(', ')}`);

  const rows: SheetRow[] = [];
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    let empty = true;
    row.eachCell((cell) => {
      if (cellToText(cell.value) !== null) empty = false;
    });
    if (empty) break;

    const cells = {} as Record<Column, string | null>;
    for (const column of COLUMNS) cells[column] = cellToText(row.getCell(positions.get(column)!).value);
    rows.push({ rowNumber, cells });
  }
  return { rows, extraColumns };
}
