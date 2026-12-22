import type { Metadata, Viewport } from 'next';
import { Inter, Outfit } from 'next/font/google';
import { cookies, headers } from 'next/headers';
import type { ReactNode } from 'react';
import { LanguageProvider } from '../components/LanguageProvider';
import { LANG_COOKIE, MESSAGES, resolveLang } from '../lib/i18n';
import './globals.css';

const inter = Inter({ subsets: ['latin', 'latin-ext'], variable: '--font-inter' });
const outfit = Outfit({ subsets: ['latin', 'latin-ext'], variable: '--font-outfit' });

async function requestLang() {
  return resolveLang((await cookies()).get(LANG_COOKIE)?.value, (await headers()).get('accept-language'));
}

export async function generateMetadata(): Promise<Metadata> {
  return { title: MESSAGES[await requestLang()].title };
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, colorScheme: 'light' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const lang = await requestLang();
  return (
    <html lang={lang} className={`${inter.variable} ${outfit.variable}`}>
      <body>
        <LanguageProvider initialLang={lang}>{children}</LanguageProvider>
      </body>
    </html>
  );
}
