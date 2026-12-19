import { base, en, en_GB, en_US, Faker, fi, generateMersenne53Randomizer, pl, pt_PT } from '@faker-js/faker';
import type { Column } from '../import/read-workbook.js';
import { TEST_ID_START, TEST_NAME_PREFIX } from '../import/scope.js';
import { CITIES, type City, type FakerLocale } from './cities.js';
import { NAME_PATTERNS, type Language } from './names.js';

export type Cell = string | number | Date | null;
export type Row = Record<Column, Cell>;

export interface Options {
  count: number;
  seed: number;
  vetShare: number;
  broken: number;
  /** Generation date; last_verified falls within the 365 days before it. */
  today: Date;
}

export interface Expected {
  /** Spreadsheet row number (header = row 1). */
  row: number;
  id: number | string;
  defect: string;
  expected: 'error' | 'warning';
}

const LOCALES = { pl, en_GB, pt_PT, fi, en_US } satisfies Record<FakerLocale, unknown>;
const LANGUAGES: Record<FakerLocale, Language> = { pl: 'pl', en_GB: 'en', pt_PT: 'pt', fi: 'fi', en_US: 'en' };
const OTHER_TYPES = ['groomer', 'behaviorist', 'trainer', 'pet_sitter', 'pet_hotel', 'pet_cemetery'];
const EXOTIC_SPECIES = ['bird', 'reptile', 'ferret', 'other_exotic'];
const VET_SPECIALTIES = [
  'surgery', 'internal_medicine', 'dermatology', 'dentistry', 'cardiology',
  'orthopedics', 'ophthalmology', 'oncology', 'neurology', 'diagnostic_imaging',
];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

const slugify = (text: string) =>
  text
    .toLowerCase()
    .replaceAll('ł', 'l')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function createGenerator({ seed, today }: Options) {
  // One seeded source, shared by our own choices and every faker locale.
  const randomizer = generateMersenne53Randomizer(seed);
  const fakers = Object.fromEntries(
    Object.entries(LOCALES).map(([name, locale]) => [name, new Faker({ locale: [locale, en, base], randomizer })]),
  ) as Record<FakerLocale, Faker>;

  const random = () => randomizer.next();
  const chance = (probability: number) => random() < probability;
  const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;
  const shuffle = <T>(items: readonly T[]) => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = int(0, i);
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    }
    return copy;
  };
  const sample = <T>(items: readonly T[], min: number, max: number) => shuffle(items).slice(0, int(min, max));

  const pickCity = (): City => {
    let left = random() * CITIES.reduce((sum, c) => sum + c.weight, 0);
    return CITIES.find((c) => (left -= c.weight) < 0) ?? CITIES.at(-1)!;
  };

  const point = ({ lat, lng, radiusKm }: City) => {
    const distance = radiusKm * Math.sqrt(random()); // uniform over the circle's area
    const angle = random() * 2 * Math.PI;
    const kmPerDegree = 111.32;
    const round = (value: number) => Math.round(value * 1e6) / 1e6;
    return {
      latitude: round(lat + (distance * Math.cos(angle)) / kmPerDegree),
      longitude: round(lng + (distance * Math.sin(angle)) / (kmPerDegree * Math.cos((lat * Math.PI) / 180))),
    };
  };

  const postalCode = (pattern: string) =>
    pattern.replace(/[#?]/g, (c) => (c === '#' ? String(int(0, 9)) : String.fromCharCode(int(65, 90))));

  const phone = (code: string) => {
    let number = `+${code}000`;
    const length = int(11, 12) + 1; // digits after the + sign, plus the sign itself
    while (number.length < length) number += int(0, 9);
    return number;
  };

  const day = 24 * 60 * 60 * 1000;
  const startOfToday = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());

  /** Columns every type shares. */
  function common(id: number, type: string): Row {
    const city = pickCity();
    const faker = fakers[city.fakerLocale];
    const language = LANGUAGES[city.fakerLocale];
    const patterns = (NAME_PATTERNS[language] ?? NAME_PATTERNS.en)[type]!;
    const business = pick(patterns).replace('{x}', faker.person.lastName());
    const slug = `${slugify(business)}-${id}`;
    return {
      id,
      type,
      name: TEST_NAME_PREFIX + business,
      country: city.country,
      city: city.city,
      region: city.region ?? null,
      timezone: city.timezone,
      street_address: faker.location.streetAddress(),
      postal_code: postalCode(city.postalCodePattern),
      ...point(city),
      phone: phone(city.phoneCountryCode),
      email: `${slug}@example.com`,
      website: chance(0.3) ? null : `https://${slug}.example.com`,
      profile_url: chance(0.2) ? `https://example.com/profile/${id}` : null,
      booking_url: chance(0.2) ? `https://example.com/book/${id}` : null,
      languages: language !== 'en' && chance(0.4) ? `${language}, en` : language,
      last_verified: new Date(startOfToday - int(1, 365) * day),
      species: null,
      specialties: null,
      services: null,
      home_visits: null,
      service_area: null,
      is_24h: null,
      accepts_emergencies: null,
      hours_mon: null,
      hours_tue: null,
      hours_wed: null,
      hours_thu: null,
      hours_fri: null,
      hours_sat: null,
      hours_sun: null,
      hours_notes: null,
    };
  }

  function setHours(row: Row, weekdays: string, saturday: string, sunday: string) {
    DAYS.forEach((d, i) => {
      row[`hours_${d}`] = i < 5 ? weekdays : i === 5 ? saturday : sunday;
    });
  }

  function vet(id: number, allowIncomplete: boolean): Row {
    const row = common(id, 'vet');

    const exotic = chance(0.1);
    // Half of the exotic clinics see no dogs or cats, so 95% of all vets do.
    const species = exotic && chance(0.5) ? [] : ['dog', 'cat'];
    if (chance(0.4)) species.push(...sample(['rabbit', 'rodent'], 1, 2));
    if (exotic) species.push(...sample(EXOTIC_SPECIES, 2, 4));
    row.species = species.join(', ');

    const own = exotic ? ['exotic_animals'] : [];
    const specialties = chance(0.1)
      ? [...own, ...sample(VET_SPECIALTIES, 2 - own.length, 4 - own.length)]
      : ['general_practice', ...own, ...sample(VET_SPECIALTIES, 0, 2)];
    row.specialties = specialties.join(', ');

    const allDay = chance(0.1);
    row.is_24h = allDay ? 'yes' : 'no';
    row.accepts_emergencies = allDay || chance(0.3) ? 'yes' : 'no';
    row.home_visits = chance(0.2) ? 'yes' : 'no';
    row.hours_notes = chance(0.3) ? 'Closed on public holidays' : null;

    if (allDay) setHours(row, '00:00-24:00', '00:00-24:00', '00:00-24:00');
    else {
      const r = random();
      const weekdays =
        r < 0.4 ? '08:00-18:00'
        : r < 0.65 ? '09:00-17:00'
        : r < 0.8 ? '08:00-12:00,14:00-19:00'
        : r < 0.95 ? '10:00-20:00'
        : '18:00-02:00';
      setHours(row, weekdays, chance(0.5) ? '09:00-13:00' : 'closed', chance(0.05) ? '10:00-14:00' : 'closed');
    }

    // Deliberately incomplete vets, which the importer warns about.
    if (allowIncomplete && chance(0.05)) {
      // Missing hours raise no warning for a 24h clinic, so those lose the phone.
      if (allDay || chance(0.5)) row.phone = null;
      else for (const d of DAYS) row[`hours_${d}`] = null;
    }
    return row;
  }

  function other(id: number, type: string): Row {
    const row = common(id, type);
    row.species = chance(0.3) ? 'dog, cat, rabbit' : 'dog, cat';
    setHours(row, '09:00-17:00', 'closed', 'closed');
    switch (type) {
      case 'groomer':
        row.services = 'grooming';
        break;
      case 'behaviorist':
        row.services = chance(0.5) ? 'behavior_consultation, training' : 'behavior_consultation';
        break;
      case 'trainer':
        row.services = 'training';
        break;
      case 'pet_sitter':
        row.services = sample(['dog_walking', 'home_visits', 'overnight_care'], 1, 3).join(', ');
        row.street_address = row.postal_code = row.latitude = row.longitude = null;
        row.service_area = `${row.city} centre and surroundings`;
        break;
      case 'pet_hotel':
        row.services = 'boarding';
        break;
      case 'pet_cemetery':
        row.services = chance(0.5) ? 'burial, cremation' : 'burial';
        break;
    }
    return row;
  }

  return { vet, other, shuffle };
}

type Defect = { description: string; expected: Expected['expected']; apply: (row: Row) => void };

/** In the order of the spec. Defect 6 (duplicate id) is handled by the caller. */
const DEFECTS: Defect[] = [
  { description: 'name is empty', expected: 'error', apply: (r) => (r.name = null) },
  { description: 'country is "Poland"', expected: 'error', apply: (r) => (r.country = 'Poland') },
  { description: 'timezone is "Europe/Krakow"', expected: 'error', apply: (r) => (r.timezone = 'Europe/Krakow') },
  { description: 'type is "doctor"', expected: 'error', apply: (r) => (r.type = 'doctor') },
  { description: 'id is "abc"', expected: 'error', apply: (r) => (r.id = 'abc') },
  { description: 'id duplicates that of the "doctor" row', expected: 'error', apply: () => {} },
  {
    description: 'name without the "[TEST] " prefix',
    expected: 'error',
    apply: (r) => (r.name = String(r.name).slice(TEST_NAME_PREFIX.length)),
  },
  { description: 'phone is "123"', expected: 'warning', apply: (r) => (r.phone = '123') },
  { description: 'hours_mon is "8-18"', expected: 'warning', apply: (r) => (r.hours_mon = '8-18') },
  {
    description: 'hours_tue has overlapping ranges',
    expected: 'warning',
    apply: (r) => (r.hours_tue = '08:00-14:00,12:00-18:00'),
  },
  { description: 'species contains "dragon"', expected: 'warning', apply: (r) => (r.species = 'dog, dragon') },
  {
    description: 'website is "[link do profilu]"',
    expected: 'warning',
    apply: (r) => (r.website = '[link do profilu]'),
  },
  { description: 'latitude without longitude', expected: 'warning', apply: (r) => (r.longitude = null) },
];

export function generate(options: Options) {
  const { count, vetShare, broken } = options;
  const g = createGenerator(options);

  const vets = Math.round(count * vetShare);
  const types = g.shuffle([
    ...Array<string>(vets).fill('vet'),
    ...Array.from({ length: count - vets }, (_, i) => OTHER_TYPES[i % OTHER_TYPES.length]!),
  ]);
  const rows = types.map((type, i) =>
    type === 'vet' ? g.vet(TEST_ID_START + 1 + i, true) : g.other(TEST_ID_START + 1 + i, type),
  );

  const expected: Expected[] = [];
  for (let i = 0; i < broken; i++) {
    const index = i % DEFECTS.length;
    const defect = DEFECTS[index]!;
    const row = g.vet(TEST_ID_START + count + 1 + i, false);
    // The duplicate copies the id of the row two places back (defect 4), as defect 5 has no number.
    if (index === 5) row.id = rows.at(-2)!.id;
    defect.apply(row);
    rows.push(row);
    expected.push({
      row: rows.length + 1,
      id: row.id as number | string,
      defect: defect.description,
      expected: defect.expected,
    });
  }
  return { rows, expected };
}
