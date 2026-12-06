#!/usr/bin/env node
/**
 * Isolated mobile app.config checks. No cloud calls; no secrets printed.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const {
  STAGING_API_BASE_URL,
  STAGING_PRODUCT_SUPABASE_URL,
  isLocalhostApi,
  mentionsStagingApi,
  mentionsStagingProduct,
} = require('./known-staging.cjs');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadConfig(env) {
  const script = `
    const mod = require(${JSON.stringify(path.join(root, 'app.config.js'))});
    const result = mod({ config: { name: 'test', plugins: [] } });
    process.stdout.write(JSON.stringify({
      apiBaseUrl: result.extra.apiBaseUrl,
      appEnv: result.extra.appEnv,
    }));
  `;
  const result = spawnSync(process.execPath, ['-e', script], {
    cwd: root,
    env: { ...process.env, ...env },
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    const message = `${result.stderr || ''}\n${result.stdout || ''}`.trim();
    const err = new Error(message || 'app.config failed');
    err.status = result.status;
    throw err;
  }
  return JSON.parse(result.stdout);
}

function assertFails(env, pattern) {
  let failed = false;
  try {
    loadConfig(env);
  } catch (error) {
    failed = true;
    assert.match(String(error.message), pattern);
  }
  assert.equal(failed, true, `expected failure matching ${pattern}`);
}

const local = loadConfig({
  MAWAHIB_APP_ENV: '',
  EXPO_PUBLIC_API_URL: '',
  MAWAHIB_API_TARGET: 'local',
});
assert.equal(local.appEnv, 'staging');
assert.ok(isLocalhostApi(local.apiBaseUrl));

const stagingHosted = loadConfig({
  MAWAHIB_APP_ENV: 'staging',
  EXPO_PUBLIC_API_URL: STAGING_API_BASE_URL,
  EXPO_PUBLIC_SUPABASE_URL: STAGING_PRODUCT_SUPABASE_URL,
});
assert.equal(stagingHosted.appEnv, 'staging');
assert.ok(mentionsStagingApi(stagingHosted.apiBaseUrl));

assertFails(
  {
    MAWAHIB_APP_ENV: 'prodution',
    EXPO_PUBLIC_API_URL: 'https://example/api/v1',
  },
  /Unsupported MAWAHIB_APP_ENV/,
);

assertFails(
  {
    MAWAHIB_APP_ENV: 'staging',
    EXPO_PUBLIC_API_URL: STAGING_API_BASE_URL,
    EXPO_PUBLIC_SUPABASE_SECRET_KEY: 'nope',
  },
  /server secrets/,
);

assertFails(
  {
    MAWAHIB_APP_ENV: 'prodution',
    EXPO_PUBLIC_API_URL: 'https://example/api/v1',
  },
  /Unsupported MAWAHIB_APP_ENV/,
);

assertFails(
  {
    MAWAHIB_APP_ENV: 'staging',
    EXPO_PUBLIC_API_URL: STAGING_API_BASE_URL,
    EXPO_PUBLIC_SUPABASE_SECRET_KEY: 'nope',
  },
  /server secrets/,
);

assertFails(
  {
    MAWAHIB_APP_ENV: 'production',
    EXPO_PUBLIC_API_URL: '',
  },
  /non-localhost EXPO_PUBLIC_API_URL/,
);

assertFails(
  {
    MAWAHIB_APP_ENV: 'production',
    EXPO_PUBLIC_API_URL: 'http://localhost:3000/api/v1',
    EXPO_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
  },
  /non-localhost EXPO_PUBLIC_API_URL/,
);

assertFails(
  {
    MAWAHIB_APP_ENV: 'production',
    EXPO_PUBLIC_API_URL: STAGING_API_BASE_URL,
    EXPO_PUBLIC_SUPABASE_URL: 'https://prodprojectref0001.supabase.co',
  },
  /known staging API host/,
);

assertFails(
  {
    MAWAHIB_APP_ENV: 'production',
    EXPO_PUBLIC_API_URL: 'https://mawahib-api-production.example/api/v1',
    EXPO_PUBLIC_SUPABASE_URL: STAGING_PRODUCT_SUPABASE_URL,
  },
  /known staging product/,
);

assertFails(
  {
    MAWAHIB_APP_ENV: 'production',
    EXPO_PUBLIC_API_URL: 'https://mawahib-api-production.example/api/v1',
    EXPO_PUBLIC_SUPABASE_URL: 'https://prodprojectref0001.supabase.co',
    EXPO_PUBLIC_SUPABASE_SECRET_KEY: 'nope',
  },
  /server secrets/,
);

const productionOk = loadConfig({
  MAWAHIB_APP_ENV: 'production',
  EXPO_PUBLIC_API_URL: 'https://mawahib-api-production.example/api/v1',
  EXPO_PUBLIC_SUPABASE_URL: 'https://prodprojectref0001.supabase.co',
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'publishable',
});
assert.equal(productionOk.appEnv, 'production');
assert.equal(
  productionOk.apiBaseUrl,
  'https://mawahib-api-production.example/api/v1',
);
assert.ok(!mentionsStagingProduct(productionOk.apiBaseUrl));

console.log('check-app-env: ok');
