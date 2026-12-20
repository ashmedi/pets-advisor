'use client';

import Image from 'next/image';
import { useActionState } from 'react';
import { login } from '../app/login/actions';
import { useLanguage } from './LanguageProvider';
import { LanguageSwitcher } from './LanguageSwitcher';

export function LoginForm() {
  const { t } = useLanguage();
  const [state, action, pending] = useActionState(login, { failed: false });
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-4">
      <div className="flex justify-end">
        <LanguageSwitcher />
      </div>
      <Image src="/logo.png" alt="PetsAdvisor" width={2168} height={725} sizes="240px" priority className="mx-auto h-20 w-auto" />
      <form action={action} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          {t.login.password}
          <input type="password" name="password" required autoComplete="current-password" className="min-h-11 rounded-xl border border-line px-3" />
        </label>
        {state.failed && !pending && <p role="alert" className="text-sm text-brand">{t.login.wrong}</p>}
        <button type="submit" disabled={pending} className="min-h-11 rounded-xl bg-brand font-medium text-white hover:bg-brand-hover disabled:opacity-50">
          {t.login.submit}
        </button>
      </form>
    </main>
  );
}
