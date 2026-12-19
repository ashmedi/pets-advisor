import { parseDay, type OpeningHours } from './hours.js';
import type { Column, SheetRow } from './read-workbook.js';
import { scopeOfId, TEST_NAME_PREFIX } from './scope.js';

const TYPES = ['vet', 'groomer', 'behaviorist', 'trainer', 'pet_sitter', 'pet_hotel', 'pet_cemetery'];
const SPECIES = ['dog', 'cat', 'rabbit', 'rodent', 'ferret', 'bird', 'reptile', 'fish', 'other_exotic'];
const SPECIALTIES = [
  'general_practice', 'surgery', 'internal_medicine', 'dermatology', 'dentistry', 'cardiology',
  'orthopedics', 'ophthalmology', 'oncology', 'neurology', 'diagnostic_imaging', 'exotic_animals',
];
const SERVICES = [
  'grooming', 'training', 'behavior_consultation', 'dog_walking', 'home_visits', 'overnight_care',
  'boarding', 'burial', 'cremation',
];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

export interface Provider {
  id: number;
  type: string;
  name: string;
  country: string;
  city: string;
  street_address: string | null;
  postal_code: string | null;
  region: string | null;
  latitude: number | null;
  longitude: number | null;
  location_source: 'sheet' | 'nominatim' | null;
  geocoded_address: string | null;
  timezone: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  profile_url: string | null;
  booking_url: string | null;
  species: string[];
  specialties: string[];
  services: string[];
  home_visits: boolean | null;
  service_area: string | null;
  languages: string[];
  is_24h: boolean | null;
  accepts_emergencies: boolean | null;
  hours_notes: string | null;
  last_verified: string | null;
  hours: OpeningHours[];
}

export interface Issue {
  row: number;
  id: number | null;
  name: string | null;
  message: string;
}

export interface ParsedRows {
  providers: { row: number; provider: Provider }[];
  errors: Issue[];
  warnings: Issue[];
  /** Ids found on rows that were skipped because of errors. */
  skippedIds: number[];
  rowsSkipped: number;
}

export function parseId(text: string | null): number | null {
  if (text === null || !/^\d+(\.0+)?$/.test(text)) return null;
  const id = Number(text);
  return id > 0 && id <= 2_147_483_647 ? id : null;
}

export function parseMultiSelect(text: string | null, isAllowed: (value: string) => boolean) {
  const parts = (text ?? '').split(/[,;]/).map((p) => p.trim().toLowerCase()).filter((p) => p !== '');
  const unique = [...new Set(parts)];
  return { values: unique.filter(isAllowed), unknown: unique.filter((v) => !isAllowed(v)) };
}

/** Returns undefined for an invalid value. */
export function parseYesNo(text: string | null): boolean | null | undefined {
  if (text === null) return null;
  const v = text.toLowerCase();
  return v === 'yes' ? true : v === 'no' ? false : undefined;
}

/** Returns null when the number is not in international format. */
export function normalizePhone(text: string): string | null {
  const phone = text.replace(/[\s\-().]/g, '');
  return /^\+[1-9]\d{6,14}$/.test(phone) ? phone : null;
}

export const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);

export function isHttpUrl(text: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(text).protocol);
  } catch {
    return false;
  }
}

export function isTimeZone(timeZone: string): boolean {
  if (/^[+-]/.test(timeZone)) return false; // UTC offsets are not IANA zone names
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

export function parseProvider(cells: Record<Column, string | null>) {
  const errors: string[] = [];
  const warnings: string[] = [];

  const required = (column: Column): string => {
    const value = cells[column];
    if (value === null) errors.push(`${column} is missing`);
    return value ?? '';
  };

  /** Optional value: invalid becomes null with a warning. */
  const optional = (column: Column, convert: (text: string) => string | null, problem: string) => {
    const value = cells[column];
    if (value === null) return null;
    const converted = convert(value);
    if (converted === null) warnings.push(`${column} "${value}" ${problem}`);
    return converted;
  };

  const multi = (column: Column, isAllowed: (value: string) => boolean) => {
    const { values, unknown } = parseMultiSelect(cells[column], isAllowed);
    for (const v of unknown) warnings.push(`${column}: unknown value "${v}"`);
    return values;
  };

  const yesNo = (column: Column) => {
    const value = parseYesNo(cells[column]);
    if (value === undefined) warnings.push(`${column} "${cells[column]}" is not yes or no`);
    return value ?? null;
  };

  const id = parseId(cells.id);
  if (id === null) errors.push(cells.id === null ? 'id is missing' : `id "${cells.id}" is not a positive integer`);

  const type = required('type');
  if (type !== '' && !TYPES.includes(type)) errors.push(`type "${type}" is not one of: ${TYPES.join(', ')}`);
  const name = required('name');
  if (id !== null && name !== '') {
    if (scopeOfId(id) === 'test' && !name.startsWith(TEST_NAME_PREFIX)) {
      errors.push('test id range requires a "[TEST] " name prefix');
    } else if (scopeOfId(id) === 'real' && name.startsWith(TEST_NAME_PREFIX.trim())) {
      errors.push('the "[TEST]" name prefix is only allowed in the test id range (900000 and above)');
    }
  }
  const country = required('country').toUpperCase();
  if (country !== '' && !/^[A-Z]{2}$/.test(country)) errors.push(`country "${cells.country}" is not a 2-letter code`);
  const city = required('city');
  const timezone = required('timezone');
  if (timezone !== '' && !isTimeZone(timezone)) errors.push(`timezone "${timezone}" is not a valid time zone`);

  let latitude: number | null = null;
  let longitude: number | null = null;
  if (cells.latitude !== null || cells.longitude !== null) {
    const lat = Number(cells.latitude ?? NaN);
    const lon = Number(cells.longitude ?? NaN);
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      latitude = lat;
      longitude = lon;
    } else {
      warnings.push(
        `latitude "${cells.latitude ?? ''}" and longitude "${cells.longitude ?? ''}" ignored: both must be present and in range`,
      );
    }
  }

  const url = (column: Column) =>
    optional(column, (v) => (isHttpUrl(v) ? v : null), 'is not an http(s) URL');

  const phone = optional('phone', normalizePhone, 'is not in international format (+48…)');
  const email = optional('email', (v) => (isEmail(v) ? v : null), 'is not an email address');
  const website = url('website');
  const profile_url = url('profile_url');
  const booking_url = url('booking_url');
  const species = multi('species', (v) => SPECIES.includes(v));
  const specialties = multi('specialties', (v) => SPECIALTIES.includes(v));
  const services = multi('services', (v) => SERVICES.includes(v));
  const home_visits = yesNo('home_visits');
  const languages = multi('languages', (v) => /^[a-z]{2}$/.test(v));
  const is_24h = yesNo('is_24h');
  const accepts_emergencies = yesNo('accepts_emergencies');

  const hours: OpeningHours[] = [];
  let knownDays = 0;
  DAYS.forEach((day, index) => {
    const column: Column = `hours_${day}`;
    const result = parseDay(cells[column], index + 1);
    if (result.problem) warnings.push(`${column}: ${result.problem}`);
    else if (cells[column] !== null) knownDays++;
    hours.push(...result.hours);
  });

  const last_verified = optional('last_verified', (v) => (isDate(v) ? v : null), 'is not a date (YYYY-MM-DD)');

  if (type === 'vet') {
    const missing: string[] = [];
    if (phone === null) missing.push('phone');
    if (cells.street_address === null) missing.push('street_address');
    if (species.length === 0) missing.push('species');
    if (is_24h === null) missing.push('is_24h');
    if (accepts_emergencies === null) missing.push('accepts_emergencies');
    if (knownDays === 0 && is_24h !== true) missing.push('opening hours');
    for (const m of missing) warnings.push(`vet without ${m}`);
  }

  const provider: Provider | null =
    errors.length > 0
      ? null
      : {
          id: id!, type, name, country, city,
          street_address: cells.street_address,
          postal_code: cells.postal_code,
          region: cells.region,
          latitude, longitude,
          location_source: latitude === null ? null : 'sheet',
          geocoded_address: null,
          timezone, phone, email, website, profile_url, booking_url,
          species, specialties, services, home_visits,
          service_area: cells.service_area,
          languages, is_24h, accepts_emergencies,
          hours_notes: cells.hours_notes,
          last_verified, hours,
        };

  return { id, provider, errors, warnings };
}

export function parseRows(rows: SheetRow[]): ParsedRows {
  const rowsById = new Map<number, number[]>();
  for (const row of rows) {
    const id = parseId(row.cells.id);
    if (id !== null) rowsById.set(id, [...(rowsById.get(id) ?? []), row.rowNumber]);
  }

  const result: ParsedRows = { providers: [], errors: [], warnings: [], skippedIds: [], rowsSkipped: 0 };
  for (const row of rows) {
    const parsed = parseProvider(row.cells);
    const sameId = parsed.id === null ? [] : rowsById.get(parsed.id)!;
    if (sameId.length > 1) parsed.errors.push(`id ${parsed.id} is used on rows ${sameId.join(', ')}`);

    const issue = (message: string): Issue => ({ row: row.rowNumber, id: parsed.id, name: row.cells.name, message });
    if (parsed.errors.length > 0) {
      // A skipped row is not imported, so only its errors are reported.
      result.errors.push(...parsed.errors.map(issue));
      result.rowsSkipped++;
      if (parsed.id !== null) result.skippedIds.push(parsed.id);
    } else {
      result.providers.push({ row: row.rowNumber, provider: parsed.provider! });
      result.warnings.push(...parsed.warnings.map(issue));
    }
  }
  return result;
}
