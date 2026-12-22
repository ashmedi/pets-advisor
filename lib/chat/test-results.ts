/** Sample results for the "test test" shortcut, so the result screen can be tried without spending AI credits. */
import type { FindVetsOutput, Vet } from './vets';

export const TEST_PHRASE = 'test test';

const base: Vet = {
  id: 0,
  name: '',
  distance_km: 0,
  street_address: null,
  postal_code: null,
  city: null,
  latitude: 52.2297,
  longitude: 21.0122,
  phone: null,
  website: null,
  booking_url: null,
  species: null,
  specialties: null,
  is_24h: false,
  accepts_emergencies: false,
  is_open_at_requested_time: true,
  open_until_local: '2026-01-01T20:00',
  hours_on_requested_day: '08:00-20:00',
};

const POOL: Vet[] = [
  { ...base, id: -1, name: 'Dr. Anna Kowalska – Dermatology Clinic', street_address: 'ul. Długa 5', postal_code: '31-147', city: 'Kraków', phone: '+48 12 345 67 89', website: 'https://example.com/kowalska', booking_url: 'https://example.com/kowalska/book', species: ['cat', 'dog'], specialties: ['dermatology'] },
  { ...base, id: -2, name: 'Dr. Piotr Nowak – Veterinary Practice', street_address: 'ul. Marszałkowska 12', postal_code: '00-001', city: 'Warszawa', phone: '+48 22 123 45 67', website: 'https://example.com/nowak', species: ['cat', 'dog', 'rabbit'], accepts_emergencies: true },
  { ...base, id: -3, name: 'Happy Paws 24h Animal Hospital', street_address: 'ul. Floriańska 20', postal_code: '31-021', city: 'Kraków', phone: '+48 12 987 65 43', species: ['cat', 'dog', 'rodent'], is_24h: true, accepts_emergencies: true, open_until_local: null },
  { ...base, id: -4, name: 'Exotic Friends Vet Centre', street_address: 'ul. Piotrkowska 80', postal_code: '90-103', city: 'Łódź', phone: '+48 42 555 01 01', website: 'https://example.com/exotic', booking_url: 'https://example.com/exotic/book', species: ['rabbit', 'ferret', 'rodent'] },
  { ...base, id: -5, name: 'Green Valley Veterinary Clinic', street_address: 'ul. Słowackiego 3', postal_code: '60-823', city: 'Poznań', phone: '+48 61 222 33 44', website: 'https://example.com/green', species: ['cat', 'dog'], hours_on_requested_day: 'closed', open_until_local: null },
  { ...base, id: -6, name: 'Dr. Maria Zielińska – Small Animals', street_address: 'ul. Świdnicka 9', postal_code: '50-067', city: 'Wrocław', phone: '+48 71 300 40 50', booking_url: 'https://example.com/zielinska/book', species: ['cat', 'rabbit'] },
  { ...base, id: -7, name: 'Vet-Med Całodobowa Klinika', street_address: 'al. Jerozolimskie 100', postal_code: '02-001', city: 'Warszawa', phone: '+48 22 600 70 80', website: 'https://example.com/vetmed', species: ['cat', 'dog'], is_24h: true, accepts_emergencies: true, open_until_local: null },
  { ...base, id: -8, name: 'Dr. Tomasz Lewandowski – Cardiology for Pets', street_address: 'ul. Półwiejska 14', postal_code: '61-888', city: 'Poznań', phone: '+48 61 800 90 10', booking_url: 'https://example.com/lewandowski/book', species: ['cat', 'dog'], specialties: ['cardiology'] },
  { ...base, id: -9, name: 'Cat Friendly Clinic Miau', street_address: 'ul. Grodzka 33', postal_code: '31-001', city: 'Kraków', phone: '+48 12 410 20 30', website: 'https://example.com/miau', booking_url: 'https://example.com/miau/book', species: ['cat'] },
  { ...base, id: -10, name: 'Rodent & Rabbit Specialists', street_address: 'ul. Wały Chrobrego 5', postal_code: '70-502', city: 'Szczecin', phone: '+48 91 433 55 66', species: ['rabbit', 'rodent', 'ferret'] },
  { ...base, id: -11, name: 'Dr. Ewa Wójcik – Dog Behaviour & Care', street_address: 'ul. Długa 50', postal_code: '80-831', city: 'Gdańsk', phone: '+48 58 301 22 11', website: 'https://example.com/wojcik', species: ['dog'] },
  { ...base, id: -12, name: 'Central Animal Hospital', street_address: 'ul. Dąbrowskiego 77', postal_code: '60-529', city: 'Poznań', phone: '+48 61 840 11 22', website: 'https://example.com/central', species: ['cat', 'dog', 'rabbit', 'rodent'], accepts_emergencies: true },
];

export function sampleResults(): Extract<FindVetsOutput, { results: Vet[] }> {
  const picked = [...POOL].sort(() => Math.random() - 0.5).slice(0, 6 + Math.floor(Math.random() * 3));
  const results = picked
    .map((vet, i) => ({ ...vet, distance_km: Math.round((0.8 + Math.random() * 6 + i) * 10) / 10 }))
    .sort((a, b) => a.distance_km - b.distance_km);
  return { resolved_place: 'Test', time_used: new Date().toISOString(), results, nearest_outside_radius: null };
}
