import { describe, expect, it } from 'vitest';
import { MESSAGES, resolveLang } from '../../lib/i18n';

const keys = (value: object, prefix = ''): string[] =>
  Object.entries(value).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [prefix + k]));

describe('translations', () => {
  it('have the same keys, none of them empty', () => {
    expect(keys(MESSAGES.pl).sort()).toEqual(keys(MESSAGES.en).sort());
    for (const messages of Object.values(MESSAGES)) expect(JSON.stringify(messages)).not.toContain('""');
  });
});

describe('default language', () => {
  it('prefers the cookie, then the first browser language', () => {
    expect(resolveLang('en', 'pl-PL')).toBe('en');
    expect(resolveLang(undefined, 'pl-PL,pl;q=0.9,en;q=0.8')).toBe('pl');
    expect(resolveLang(undefined, 'en-GB,pl;q=0.9')).toBe('en');
    expect(resolveLang('de', null)).toBe('en');
  });
});
