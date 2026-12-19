import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { applyImport, finishRun, loadExisting, previewChanges, startRun } from './apply.js';
import { loadEnv } from './env.js';
import { geocodeMode, geocodeProviders, nominatimSearch } from './geocode.js';
import { parseRows } from './parse-provider.js';
import { readWorkbook } from './read-workbook.js';
import { displayTime, formatReport, saveReport, type Report } from './report.js';
import type { Scope } from './scope.js';

const USAGE = 'Usage: npm run import -- --file data/<file>.xlsx [--dry-run] [--no-geocode] [--force]';

async function main() {
  const { values } = parseArgs({
    options: {
      file: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      'no-geocode': { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
    },
  });
  const file = values.file;
  if (!file) throw new Error(USAGE);
  const dryRun = values['dry-run'];

  const env = loadEnv();
  const started = new Date();
  const sheet = await readWorkbook(file);
  const parsed = parseRows(sheet.rows);
  const providers = parsed.providers.map((p) => p.provider);

  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const existing = await loadExisting(db);
  const preview = previewChanges(
    existing,
    new Set(providers.map((p) => p.id)),
    new Set(parsed.skippedIds),
    values.force,
  );

  const report: Report = {
    file,
    timestamp: displayTime(started),
    scope: preview.scope,
    status: dryRun ? 'DRY RUN' : preview.abortReason ? 'ABORTED' : 'APPLIED',
    problem: preview.abortReason,
    rowsRead: sheet.rows.length,
    rowsImported: providers.length,
    rowsSkipped: parsed.rowsSkipped,
    geocoding: null,
    deactivated: preview.deactivatedIds.length,
    deactivatedIds: preview.deactivatedIds,
    keptIds: preview.keptIds,
    reactivated: preview.reactivated,
    fileWarnings: sheet.extraColumns.map((c) => `extra column "${c}" ignored`),
    errors: parsed.errors,
    warnings: parsed.warnings,
  };

  const output = async () => {
    console.log(formatReport(report));
    console.log(`\nSaved: ${await saveReport(report, started)}`);
  };
  const nothingApplied = () => {
    report.rowsImported = 0;
    report.deactivated = 0;
    report.deactivatedIds = [];
    report.keptIds = [];
    report.reactivated = 0;
  };

  if (report.status === 'ABORTED') {
    nothingApplied();
    await output();
    process.exitCode = 1;
    return;
  }

  report.geocoding = await geocodeProviders(providers, existing, {
    mode: geocodeMode(preview.scope, dryRun, values['no-geocode']),
    search: nominatimSearch(env.NOMINATIM_EMAIL),
    warn: (provider, message) => {
      const row = parsed.providers.find((p) => p.provider === provider)!.row;
      report.warnings.push({ row, id: provider.id, name: provider.name, message });
    },
  });

  if (dryRun) {
    await output();
    return;
  }

  // 'mixed' and 'none' have an abort reason, so a run that gets here has a real scope.
  const scope = preview.scope as Scope;
  const runId = await startRun(db, file, scope);
  try {
    const result = await applyImport(db, runId, providers, scope, parsed.skippedIds);
    report.rowsImported = result.imported;
    report.deactivated = result.deactivated;
    report.deactivatedIds = result.deactivated_ids;
    report.reactivated = result.reactivated;
  } catch (error) {
    report.status = 'FAILED';
    report.problem = error instanceof Error ? error.message : String(error);
    nothingApplied();
    process.exitCode = 1;
  }

  // Save the local report first, so it exists even if updating the run fails.
  await output();
  await finishRun(db, runId, report);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
