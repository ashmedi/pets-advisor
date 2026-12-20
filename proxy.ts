// Next.js middleware (called "proxy" since Next 16): the password gate.
import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE, gateFor, verifyToken } from './lib/auth';

const CONFIG_ERROR = `<!doctype html><meta charset="utf-8"><title>Configuration error</title>
<h1>Configuration error</h1>
<p>SITE_PASSWORD and SITE_COOKIE_SECRET must both be set. The app is not served until they are.</p>`;

export async function proxy(request: NextRequest) {
  const gate = gateFor(process.env);
  if (gate === 'misconfigured') {
    return new NextResponse(CONFIG_ERROR, { status: 500, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
  const { pathname } = request.nextUrl;
  if (gate === 'open' || pathname === '/login') return NextResponse.next();

  const token = request.cookies.get(AUTH_COOKIE)?.value;
  if (await verifyToken(token, process.env.SITE_PASSWORD!, process.env.SITE_COOKIE_SECRET!)) return NextResponse.next();

  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return NextResponse.redirect(new URL('/login', request.url));
}

// Everything except static files.
export const config = { matcher: ['/((?!_next/static|_next/image|logo\\.png$|icon\\.png$).*)'] };
