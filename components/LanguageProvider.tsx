'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { LANG_COOKIE, MESSAGES, type Lang, type Messages } from '../lib/i18n';

const Context = createContext<{ lang: Lang; t: Messages; setLang: (lang: Lang) => void } | null>(null);

export function LanguageProvider({ initialLang, children }: { initialLang: Lang; children: ReactNode }) {
  const [lang, setState] = useState(initialLang);

  const setLang = (next: Lang) => {
    document.cookie = `${LANG_COOKIE}=${next}; max-age=${365 * 24 * 60 * 60}; path=/; samesite=lax`;
    document.documentElement.lang = next;
    document.title = MESSAGES[next].title;
    setState(next);
  };

  return <Context value={{ lang, t: MESSAGES[lang], setLang }}>{children}</Context>;
}

export function useLanguage() {
  const value = useContext(Context);
  if (!value) throw new Error('LanguageProvider is missing');
  return value;
}
