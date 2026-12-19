import { mkdir, writeFile } from 'node:fs/promises';
import type { GeocodeStats } from './geocode.js';
import type { Issue } from './parse-provider.js';
import type { FileScope } from './scope.js';

export interface Report {
  file: string;
  timestamp: string;
  scope: FileScope;
  status: 'DRY RUN' | 'APPLIED' | 'ABORTED' | 'FAILED';
  /** Why the run was aborted or failed, or why a real run would be. */
  problem: string | null;
  rowsRead: number;
  rowsImported: number;
  rowsSkipped: number;
  geocoding: GeocodeStats | null;
  deactivated: number;
  deactivatedIds: number[];
  /** Active providers left unchanged because their row has errors. */
  keptIds: number[];
  reactivated: number;
  fileWarnings: string[];
  errors: Issue[];
  warnings: Issue[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const dateParts = (d: Date) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())];
const timeParts = (d: Date) => [pad(d.getHours()), pad(d.getMinutes()), pad(d.getSeconds())];

export const displayTime = (d: Date) => `${dateParts(d).join('-')} ${timeParts(d).join(':')}`;
export const fileTime = (d: Date) => `${dateParts(d).join('')}-${timeParts(d).join('')}`;

const label = (i: Issue) => `row ${i.row}${i.id === null ? '' : `, id ${i.id}`}`;

function geocodingLine(status: Report['status'], g: GeocodeStats): string {
  const parts =
    status === 'DRY RUN'
      ? [`${g.wouldGeocode} would be geocoded`, `${g.reused} reused`, `${g.notFound} not found`]
      : [`${g.found} new`, `${g.reused} reused`, `${g.notFound} not found`];
  if (g.failed > 0) parts.push(`${g.failed} failed`);
  if (g.notAttempted > 0) parts.push(`${g.notAttempted} not attempted`);
  parts.push(`${g.withoutStreet} without street address`);
  return `Geocoded: ${parts.join(', ')} | Nominatim calls: ${g.calls}`;
}

export function formatReport(r: Report): string {
  const lines = [
    `Import report – ${r.file} – ${r.timestamp} – ${r.status}`,
    `Scope: ${r.scope.toUpperCase()}`,
    `Rows read: ${r.rowsRead} | imported: ${r.rowsImported} | skipped: ${r.rowsSkipped}`,
  ];
  if (r.geocoding) lines.push(geocodingLine(r.status, r.geocoding));
  lines.push(`Deactivated: ${r.deactivated} | Reactivated: ${r.reactivated}`);
  if (r.deactivatedIds.length > 0) lines.push(`Deactivated ids: ${r.deactivatedIds.join(', ')}`);
  if (r.keptIds.length > 0) lines.push(`Kept unchanged because their row has errors, ids: ${r.keptIds.join(', ')}`);
  if (r.problem) lines.push('', `${r.status === 'DRY RUN' ? 'A REAL RUN WOULD ABORT' : r.status}: ${r.problem}`);

  if (r.errors.length > 0) {
    lines.push('', 'ERRORS (rows skipped)', ...r.errors.map((e) => `  ${label(e)}: ${e.message}`));
  }

  if (r.fileWarnings.length > 0 || r.warnings.length > 0) {
    lines.push('', 'WARNINGS', ...r.fileWarnings.map((w) => `  ${w}`));
    const byRow = [...r.warnings].sort((a, b) => a.row - b.row);
    let row = 0;
    for (const w of byRow) {
      if (w.row !== row) lines.push(`  ${label(w)}${w.name ? ` (${w.name})` : ''}:`);
      row = w.row;
      lines.push(`    ${w.message}`);
    }
  }
  return lines.join('\n');
}

export async function saveReport(report: Report, started: Date): Promise<string> {
  const path = `reports/import-${fileTime(started)}.json`;
  await mkdir('reports', { recursive: true });
  await writeFile(path, JSON.stringify(report, null, 2), 'utf8');
  return path;
}
