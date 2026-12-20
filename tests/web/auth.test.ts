import { describe, expect, it } from 'vitest';
import { AUTH_MAX_AGE_SECONDS, createToken, gateFor, isCorrectPassword, verifyToken } from '../../lib/auth';

const secret = 's'.repeat(32);

describe('cookie signing', () => {
  it('accepts its own token until it expires', async () => {
    const token = await createToken('pw', secret, 1000);
    expect(await verifyToken(token, 'pw', secret, 2000)).toBe(true);
    expect(await verifyToken(token, 'pw', secret, 1000 + AUTH_MAX_AGE_SECONDS * 1000)).toBe(false);
  });

  it('rejects tampering, another secret, a changed password and junk', async () => {
    const token = await createToken('pw', secret);
    const [expires, signature] = token.split('.');
    expect(await verifyToken(`${Number(expires) + 1}.${signature}`, 'pw', secret)).toBe(false);
    expect(await verifyToken(token, 'pw', 'other-secret')).toBe(false);
    expect(await verifyToken(token, 'new-password', secret)).toBe(false);
    for (const junk of [undefined, '', 'a.b', `${token}.x`]) expect(await verifyToken(junk, 'pw', secret)).toBe(false);
  });

  it('checks the password', async () => {
    expect(await isCorrectPassword('pw', 'pw', secret)).toBe(true);
    expect(await isCorrectPassword('pW', 'pw', secret)).toBe(false);
    expect(await isCorrectPassword('', 'pw', secret)).toBe(false);
  });
});

describe('configuration check', () => {
  it.each([
    [{}, 'open'],
    [{ SITE_PASSWORD: 'pw', SITE_COOKIE_SECRET: secret }, 'password'],
    [{ SITE_PASSWORD: 'pw' }, 'misconfigured'],
    [{ VERCEL: '1' }, 'misconfigured'],
    [{ VERCEL: '1', SITE_PASSWORD: 'pw' }, 'misconfigured'],
    [{ VERCEL: '1', SITE_COOKIE_SECRET: secret }, 'misconfigured'],
    [{ VERCEL: '1', SITE_PASSWORD: 'pw', SITE_COOKIE_SECRET: secret }, 'password'],
  ])('%o → %s', (env, gate) => {
    expect(gateFor(env)).toBe(gate);
  });
});
