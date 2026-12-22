'use client';

import type { FindVetsOutput, Vet } from '../lib/chat/vets';
import { useLanguage } from './LanguageProvider';

const button = 'flex min-h-11 items-center justify-center rounded-full border px-5 font-semibold';
const secondary = `${button} border-line bg-surface text-brand hover:bg-brand-tint`;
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
    <li className="rounded-3xl border border-line bg-surface p-5 shadow-card">
      {outside && (
        <p className="mb-2 text-sm font-medium text-brand">{t.card.nearest.replace('{km}', String(vet.distance_km))}</p>
      )}
      <p className="font-bold">{vet.name}</p>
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
      <div className="mt-3 flex flex-wrap gap-2">
        {vet.phone && (
          <a href={`tel:${vet.phone.replace(/[^+\d]/g, '')}`} className={`${button} border-brand bg-brand text-white hover:bg-brand-hover`}>
            {t.card.call}
          </a>
        )}
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${vet.latitude},${vet.longitude}`} {...external} className={secondary}>
          {t.card.directions}
        </a>
        {website && <a href={website} {...external} className={secondary}>{t.card.website}</a>}
        {booking && <a href={booking} {...external} className={secondary}>{t.card.book}</a>}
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
