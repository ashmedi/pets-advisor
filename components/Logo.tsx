import { Paw } from './Paw';

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span role="img" aria-label="Aiunoo" className={`inline-flex items-center gap-2 font-logo leading-none font-semibold tracking-tight ${className}`}>
      <Paw className="h-[1.1em] w-[1.1em] text-brand" />
      <span aria-hidden="true">
        <span className="text-brand">ai</span>
        <span className="text-ink">unoo</span>
      </span>
    </span>
  );
}
