'use client';

import { useEffect, useState } from 'react';
import { useLanguage } from './LanguageProvider';

const STORAGE_KEY = 'disclaimer-collapsed';

export function Disclaimer() {
  const { t } = useLanguage();
  const [collapsed, setCollapsed] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === '1');
    } catch {
      // Storage can be blocked; the notice then starts open.
    }
  }, []);

  const collapse = (value: boolean) => {
    setCollapsed(value);
    try {
      localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
    } catch {
      // Not remembered, which is harmless.
    }
  };

  if (collapsed) {
    return (
      <div className="flex justify-end px-4">
        <button type="button" onClick={() => collapse(false)} className="min-h-11 rounded-full px-2 text-sm text-brand underline">
          {t.disclaimer.show}
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2 bg-brand-tint py-1 pr-1 pl-4 text-sm">
      <div className="flex-1 py-2">
        <p>
          {t.disclaimer.line}{' '}
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} className="text-brand underline">
            {expanded ? t.disclaimer.less : t.disclaimer.more}
          </button>
        </p>
        {expanded && <p className="mt-2">{t.disclaimer.full}</p>}
      </div>
      <button
        type="button"
        aria-label={t.disclaimer.hide}
        title={t.disclaimer.hide}
        onClick={() => collapse(true)}
        className="min-h-11 min-w-11 rounded-full text-xl text-brand"
      >
        ×
      </button>
    </div>
  );
}
