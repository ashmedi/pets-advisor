'use client';

import { useLanguage } from './LanguageProvider';

export function LanguageSwitcher() {
  const { lang, t, setLang } = useLanguage();
  return (
    <div role="group" aria-label={t.language} className="flex items-center text-sm">
      {(['pl', 'en'] as const).map((code, i) => (
        <span key={code} className="flex items-center">
          {i > 0 && <span aria-hidden="true" className="text-line">|</span>}
          <button
            type="button"
            lang={code}
            aria-pressed={lang === code}
            onClick={() => setLang(code)}
            className={`min-h-11 min-w-11 rounded-full uppercase ${lang === code ? 'font-semibold text-brand' : 'text-muted'}`}
          >
            {code}
          </button>
        </span>
      ))}
    </div>
  );
}
