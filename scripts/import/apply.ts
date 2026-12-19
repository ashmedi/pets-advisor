import type { SupabaseClient } from '@supabase/supabase-js';
import type { ExistingProvider } from './geocode.js';
import type { Provider } from './parse-provider.js';
import type { Report } from './report.js';
import { fileScope, scopeOfId, type Scope } from './scope.js';

export interface ApplyResult {
  imported: number;
  reactivated: number;
  deactivated: number;
  deactivated_ids: number[];
}

export async function loadExisting(db: SupabaseClient): Promise<Map<number, ExistingProvider>> {
  const all = new Map<number, ExistingProvider>();
  const page = 1000; // Supabase returns at most this many rows per request
  for (let from = 0; ; from += page) {
    const { data, error } = await db
      .from('providers')
      .select('id, is_active, latitude, longitude, location_source, geocoded_address')
      .order('id')
      .range(from, from + page - 1);
    if (error) throw new Error(`Could not read providers from Supabase: ${error.message}`);
    for (const row of data as ExistingProvider[]) all.set(row.id, row);
    if (data.length < page) return all;
  }
}

/** What a run would do to the active flags, and whether the safety check stops it. */
export function previewChanges(
  existing: Map<number, ExistingProvider>,
  validIds: Set<number>,
  skippedIds: Set<number>,
  force: boolean,
) {
  const scope = fileScope(validIds);
  // Only providers in the file's scope count, and only they can be deactivated.
  const active = [...existing.values()].filter((p) => p.is_active && scopeOfId(p.id) === scope);
  const missing = active.filter((p) => !validIds.has(p.id));
  // A row with errors is still in the sheet, so its provider is not deactivated.
  const keptIds = missing.filter((p) => skippedIds.has(p.id)).map((p) => p.id);
  const deactivatedIds = missing.filter((p) => !skippedIds.has(p.id)).map((p) => p.id);
  const reactivated = [...existing.values()].filter((p) => !p.is_active && validIds.has(p.id)).length;

  let abortReason: string | null = null;
  if (scope === 'none') abortReason = 'no valid rows';
  else if (scope === 'mixed') abortReason = 'File mixes real and test providers. Import them separately.';
  else if (!force && active.length >= 10 && deactivatedIds.length > active.length / 2) {
    abortReason =
      `the run would deactivate ${deactivatedIds.length} of ${active.length} active providers ` +
      '(more than 50%); use --force if this is intended';
  }
  return { scope, deactivatedIds, keptIds, reactivated, abortReason };
}

export async function startRun(db: SupabaseClient, sourceFile: string, scope: Scope): Promise<number> {
  const { data, error } = await db
    .from('import_runs')
    .insert({ source_file: sourceFile, scope })
    .select('id')
    .single();
  if (error) throw new Error(`Could not create the import run: ${error.message}`);
  return data.id as number;
}

export async function applyImport(
  db: SupabaseClient,
  runId: number,
  providers: Provider[],
  scope: Scope,
  skippedIds: number[],
): Promise<ApplyResult> {
  const { data, error } = await db.rpc('apply_provider_import', {
    p_run_id: runId,
    p_rows: providers,
    p_scope: scope,
    p_keep_ids: skippedIds,
  });
  if (error) throw new Error(`Import failed, nothing was changed: ${error.message}`);
  return data as ApplyResult;
}

export async function finishRun(db: SupabaseClient, runId: number, report: Report): Promise<void> {
  const failed = report.status === 'FAILED';
  const { error } = await db
    .from('import_runs')
    .update({
      finished_at: new Date().toISOString(),
      status: failed ? 'failed' : 'succeeded',
      rows_read: report.rowsRead,
      rows_imported: report.rowsImported,
      rows_skipped: report.rowsSkipped,
      providers_deactivated: report.deactivated,
      providers_reactivated: report.reactivated,
      report,
    })
    .eq('id', runId);
  if (error) throw new Error(`Could not update import run ${runId}: ${error.message}`);
}
