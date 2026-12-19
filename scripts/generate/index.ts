import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { generate } from './generate.js';
import { summarize, toWorkbook } from './output.js';

const USAGE =
  'Usage: npm run generate:test-data -- --count <1-5000> [--seed <n>] [--vet-share <0-1>] [--broken <n>] [--out <path>] [--overwrite]';

function numberOption(name: string, text: string, isValid: (n: number) => boolean): number {
  const value = Number(text);
  if (text.trim() === '' || !isValid(value)) throw new Error(`Invalid --${name} "${text}".\n${USAGE}`);
  return value;
}

async function main() {
  const { values } = parseArgs({
    options: {
      count: { type: 'string' },
      seed: { type: 'string', default: '42' },
      'vet-share': { type: 'string', default: '0.8' },
      broken: { type: 'string', default: '0' },
      out: { type: 'string', default: 'data/test-providers.xlsx' },
      overwrite: { type: 'boolean', default: false },
    },
  });
  if (values.count === undefined) throw new Error(USAGE);

  const options = {
    count: numberOption('count', values.count, (n) => Number.isInteger(n) && n >= 1 && n <= 5000),
    seed: numberOption('seed', values.seed, (n) => Number.isInteger(n) && n >= 0),
    vetShare: numberOption('vet-share', values['vet-share'], (n) => n >= 0 && n <= 1),
    broken: numberOption('broken', values.broken, (n) => Number.isInteger(n) && n >= 0),
    today: new Date(),
  };
  const out = values.out;
  if (existsSync(out) && !values.overwrite) throw new Error(`${out} already exists. Add --overwrite to replace it.`);

  const { rows, expected } = generate(options);
  await mkdir(dirname(out), { recursive: true });
  await toWorkbook(rows).xlsx.writeFile(out);
  await writeFile(`${out}.expected.json`, JSON.stringify(expected, null, 2), 'utf8');
  console.log(summarize(rows, expected, out));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
