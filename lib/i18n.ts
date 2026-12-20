import en from '../messages/en.json';
import pl from '../messages/pl.json';

export type Lang = 'pl' | 'en';
export type Messages = typeof en;

// The two-way assignment fails the typecheck when a key is missing in either file.
export const MESSAGES: Record<Lang, Messages> = { en, pl: pl satisfies Messages };
export const _enHasAllPlKeys: typeof pl = en;

export const LANG_COOKIE = 'lang';

/** The cookie wins; otherwise Polish only if the browser's first preference is Polish. */
export function resolveLang(cookie: string | undefined, acceptLanguage: string | null): Lang {
  if (cookie === 'pl' || cookie === 'en') return cookie;
  return acceptLanguage?.trim().toLowerCase().startsWith('pl') ? 'pl' : 'en';
}
