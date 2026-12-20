'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AUTH_COOKIE, AUTH_MAX_AGE_SECONDS, createToken, gateFor, isCorrectPassword } from '../../lib/auth';

export async function login(_previous: { failed: boolean }, form: FormData): Promise<{ failed: boolean }> {
  if (gateFor(process.env) !== 'password') redirect('/');
  const password = process.env.SITE_PASSWORD!;
  const secret = process.env.SITE_COOKIE_SECRET!;

  if (!(await isCorrectPassword(String(form.get('password') ?? ''), password, secret))) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return { failed: true };
  }
  (await cookies()).set(AUTH_COOKIE, await createToken(password, secret), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: AUTH_MAX_AGE_SECONDS,
    path: '/',
  });
  redirect('/');
}
