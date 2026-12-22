'use client';

import Image from 'next/image';
import { useLanguage } from './LanguageProvider';

/** The dog and cat on their line, with the legal links under it. */
export function PageFooter({ className = '' }: { className?: string }) {
  const { t } = useLanguage();
  return (
    <footer className={className}>
      <Image
        src="/images/dog-cat.png"
        alt=""
        width={2172}
        height={724}
        loading="eager"
        sizes="(min-width: 960px) 928px, 100vw"
        className="aspect-[2172/315] w-full object-cover object-[50%_56%]"
      />
      <p className="pt-4 text-center text-sm">
        {t.footer.legal} <span aria-hidden="true" className="px-3">|</span> {t.footer.company}
      </p>
    </footer>
  );
}
