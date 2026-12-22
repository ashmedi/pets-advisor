'use client';

import type { FindVetsOutput, Vet } from '../lib/chat/vets';
import { useLanguage } from './LanguageProvider';
import { Paw } from './Paw';

const action = 'flex min-h-11 items-center justify-center gap-2 rounded-full border border-brand bg-surface px-4 text-sm font-semibold whitespace-nowrap text-brand hover:bg-brand-tint';

function ExternalIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  );
}
/** Only web addresses become links: the data is imported from spreadsheets. */
const webUrl = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);
const external = { target: '_blank', rel: 'noopener noreferrer' };

function VetCard({ vet, outside }: { vet: Vet; outside: boolean }) {
  const { t } = useLanguage();
  const hours = vet.hours_on_requested_day;
  const status = vet.open_until_local
    ? t.card.openUntil.replace('{time}', vet.open_until_local.slice(11, 16))
    : hours && !vet.is_24h
      ? t.card.today.replace('{hours}', hours === 'closed' ? t.card.closed : hours)
      : null;
  const badges = [vet.is_24h && t.card.h24, vet.accepts_emergencies && t.card.emergencies].filter(Boolean);
  const labels = [
    ...(vet.species ?? []).map((code) => t.species[code as keyof typeof t.species]),
    ...(vet.specialties ?? []).map((code) => t.specialties[code as keyof typeof t.specialties]),
  ].filter(Boolean);
  const address = [vet.street_address, [vet.postal_code, vet.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const website = webUrl(vet.website);
  const booking = webUrl(vet.booking_url);

  return (
    <li className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-4 shadow-card sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <div aria-hidden="true" className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-brand-tint text-brand">
          <Paw className="size-8" />
        </div>
        <div className="min-w-0 flex-1 border-l border-line pl-4">
          {outside && (
            <p className="mb-1 text-sm font-medium text-brand">{t.card.nearest.replace('{km}', String(vet.distance_km))}</p>
          )}
          <p className="text-lg leading-snug font-bold">{vet.name}</p>
          <p className="text-sm text-muted">{[`${vet.distance_km} km`, vet.city].filter(Boolean).join(' · ')}</p>
          {address && <p className="mt-1">{address}</p>}
          {(status || badges.length > 0) && (
            <p className="mt-1 flex flex-wrap items-center gap-2">
              {status}
              {badges.map((badge) => (
                <span key={String(badge)} className="rounded-full bg-brand-tint px-2 py-0.5 text-xs font-medium text-brand">
                  {badge}
                </span>
              ))}
            </p>
          )}
          {labels.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1">
              {labels.map((label) => (
                <li key={label} className="rounded-full border border-line px-2 py-0.5 text-xs text-muted">{label}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 sm:w-40 sm:shrink-0 sm:flex-col">
        {vet.phone && (
          <a href={`tel:${vet.phone.replace(/[^+\d]/g, '')}`} className={action}>
            {t.card.call}
          </a>
        )}
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${vet.latitude},${vet.longitude}`} {...external} className={action}>
          <ExternalIcon />
          {t.card.directions}
        </a>
        {website && (
          <a href={website} {...external} className={action}>
            <ExternalIcon />
            {t.card.website}
          </a>
        )}
        {booking && (
          <a href={booking} {...external} className={action}>
            <ExternalIcon />
            {t.card.book}
          </a>
        )}
      </div>
    </li>
  );
}

/** Rendered from the tool result, never from the AI's text. */
export function VetCards({ output }: { output: FindVetsOutput }) {
  if ('error' in output) return null;
  const outside = output.nearest_outside_radius;
  return (
    <ul className="flex flex-col gap-3">
      {output.results.map((vet) => (
        <VetCard key={vet.id} vet={vet} outside={false} />
      ))}
      {outside && <VetCard vet={outside} outside />}
    </ul>
  );
}
