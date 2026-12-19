import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { z } from 'zod';
import { applyImport, finishRun, loadExisting, previewChanges, startRun } from './apply.js';
import { geocodeProviders, nominatimSearch } from './geocode.js';
import { parseRows } from './parse-provider.js';
import { readWorkbook } from './read-workbook.js';
import { displayTime, formatReport, saveReport, type Report } from './report.js';

const USAGE = 'Usage: npm run import -- --file data/<file>.xlsx [--dry-run] [--no-geocode] [--force]';

function loadEnv() {
  dotenv.config({ path: '.env.local', quiet: true });
  const required = z.string({ error: 'is missing' }).trim().min(1, 'is empty');
  const result = z
    .object({ SUPABASE_URL: required, SUPABASE_SECRET_KEY: required, NOMINATIM_EMAIL: required })
    .safeParse(process.env);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `${i.path.join('.')} ${i.message}`);
    throw new Error(`Check .env.local: ${problems.join(', ')}`);
  }
  return result.data;
}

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
    mode: values['no-geocode'] ? 'no-geocode' : dryRun ? 'dry-run' : 'geocode',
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

  const runId = await startRun(db, file);
  try {
    const result = await applyImport(db, runId, providers, parsed.skippedIds);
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
