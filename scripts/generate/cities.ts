export type FakerLocale = 'pl' | 'en_GB' | 'pt_PT' | 'fi' | 'en_US';

export interface City {
  city: string;
  country: string;
  region?: string;
  timezone: string;
  lat: number;
  lng: number;
  radiusKm: number;
  /** Relative share of providers placed in this city. */
  weight: number;
  fakerLocale: FakerLocale;
  phoneCountryCode: string;
  /** # is a digit, ? is an uppercase letter; everything else is copied. */
  postalCodePattern: string;
}

const poland = {
  country: 'PL',
  timezone: 'Europe/Warsaw',
  radiusKm: 6,
  fakerLocale: 'pl',
  phoneCountryCode: '48',
  postalCodePattern: '##-###',
} as const;

export const CITIES: City[] = [
  { ...poland, city: 'Kraków', lat: 50.0614, lng: 19.9366, weight: 20 },
  { ...poland, city: 'Warszawa', lat: 52.2297, lng: 21.0122, weight: 25 },
  { ...poland, city: 'Wrocław', lat: 51.1079, lng: 17.0385, weight: 12 },
  { ...poland, city: 'Poznań', lat: 52.4064, lng: 16.9252, weight: 10 },
  { ...poland, city: 'Gdańsk', lat: 54.352, lng: 18.6466, weight: 8 },
  {
    city: 'London', country: 'GB', timezone: 'Europe/London', lat: 51.5074, lng: -0.1278, radiusKm: 6,
    weight: 8, fakerLocale: 'en_GB', phoneCountryCode: '44', postalCodePattern: 'SW1A #??',
  },
  {
    city: 'Lisbon', country: 'PT', timezone: 'Europe/Lisbon', lat: 38.7223, lng: -9.1393, radiusKm: 6,
    weight: 5, fakerLocale: 'pt_PT', phoneCountryCode: '351', postalCodePattern: '####-###',
  },
  {
    city: 'Helsinki', country: 'FI', timezone: 'Europe/Helsinki', lat: 60.1699, lng: 24.9384, radiusKm: 6,
    weight: 5, fakerLocale: 'fi', phoneCountryCode: '358', postalCodePattern: '00###',
  },
  {
    city: 'New York', country: 'US', region: 'NY', timezone: 'America/New_York', lat: 40.7128, lng: -74.006,
    radiusKm: 6, weight: 7, fakerLocale: 'en_US', phoneCountryCode: '1', postalCodePattern: '10###',
  },
];
