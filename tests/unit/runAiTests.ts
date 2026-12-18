import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const tests = [
  'tests/unit/aiRegression.test.ts',
  'tests/unit/datasetPriceFilter.test.ts',
  'tests/unit/priceFilter.test.js',
  'tests/unit/radiusFilter.test.ts',
  'tests/unit/multiTurnChat.test.ts',
];
for (const file of tests) {
  const directory = mkdtempSync(path.join(tmpdir(), 'phongtro-ai-suite-'));
  try {
    const bootstrap = `await import('./server/db.ts').then(db => db.ensureDatabaseConnection()); await import('./${file}');`;
    const result = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', bootstrap], {
      stdio: 'inherit', env: {
        ...process.env, SQLITE_DB_PATH: path.join(directory, 'test.sqlite'),
        API_HNQ_KEY: '', GEMINI_API_KEY: '', GOOGLE_API_KEY: '', GOOGLE_GENAI_API_KEY: '',
        SUPABASE_SERVICE_ROLE_KEY: '', SUPABASE_ANON_KEY: '',
      },
    });
    if (result.status !== 0) process.exitCode = 1;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
