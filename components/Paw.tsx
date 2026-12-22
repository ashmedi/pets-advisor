/** The Aiunoo paw with a heart; takes its colour from the text colour. */
export const PAW_PATHS = [
  'M50 44C64 44 78 64 78 78C78 88 70 92 62 90C57 89 54 88 50 88C46 88 43 89 38 90C30 92 22 88 22 78C22 64 36 44 50 44ZM50 82L41 73C37 69 40 62 46 63C48 64 49.5 65.5 50 67C50.5 65.5 52 64 54 63C60 62 63 69 59 73Z',
];
export const PAW_TOES = [
  { cx: 15, cy: 50, rx: 9, ry: 12, r: -25 },
  { cx: 36, cy: 27, rx: 10, ry: 13.5, r: -8 },
  { cx: 64, cy: 27, rx: 10, ry: 13.5, r: 8 },
  { cx: 85, cy: 50, rx: 9, ry: 12, r: 25 },
];

export function Paw({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" className={className} fill="currentColor">
      {PAW_TOES.map((t) => (
        <ellipse key={t.cx} cx={t.cx} cy={t.cy} rx={t.rx} ry={t.ry} transform={`rotate(${t.r} ${t.cx} ${t.cy})`} />
      ))}
      <path fillRule="evenodd" d={PAW_PATHS[0]} />
    </svg>
  );
}
