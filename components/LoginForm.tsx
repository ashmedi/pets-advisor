'use client';

import { useActionState } from 'react';
import { login } from '../app/login/actions';
import { useLanguage } from './LanguageProvider';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Logo } from './Logo';

export function LoginForm() {
  const { t } = useLanguage();
  const [state, action, pending] = useActionState(login, { failed: false });
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4">
      <div className="flex justify-end">
        <LanguageSwitcher />
      </div>
      <Logo className="justify-center text-5xl" />
      <form action={action} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          {t.login.password}
          <input type="password" name="password" required autoComplete="current-password" className="min-h-11 rounded-full border border-line px-4" />
        </label>
        {state.failed && !pending && <p role="alert" className="text-sm text-brand">{t.login.wrong}</p>}
        <button type="submit" disabled={pending} className="min-h-11 rounded-full bg-brand font-semibold text-white hover:bg-brand-hover disabled:opacity-50">
          {t.login.submit}
        </button>
      </form>
    </main>
  );
}
