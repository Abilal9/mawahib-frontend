/**
 * Expo app config — evaluated in Node when Expo CLI starts.
 *
 * Nest API base URL is resolved HERE (not in the Metro client dotenv merge),
 * so `npm run start:local` / `start:railway` shell values always win over
 * `.env` / `.env.development`. See docs/API_ENV.md.
 *
 * Export a function so Expo passes the static app.json config in. Spreading
 * that config keeps plugins, icons, and the bundle id from app.json.
 */
const {
  STAGING_API_BASE_URL,
  isLocalhostApi,
  mentionsStagingApi,
  mentionsStagingProduct,
} = require('./scripts/known-staging.cjs');

const LOCAL_API_BASE_URL = 'http://localhost:3000/api/v1';
/** Current shared hosted API — staging, despite the Railway service name. */
const RAILWAY_API_BASE_URL = STAGING_API_BASE_URL;

function normalizeApiBaseUrl(raw) {
  if (typeof raw !== 'string') {
    return LOCAL_API_BASE_URL;
  }
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : LOCAL_API_BASE_URL;
}

function resolveAppEnv() {
  const raw = (process.env.MAWAHIB_APP_ENV || '').trim().toLowerCase();
  if (!raw) return 'staging';
  if (raw === 'production' || raw === 'staging') return raw;
  throw new Error(
    `Unsupported MAWAHIB_APP_ENV="${process.env.MAWAHIB_APP_ENV}". Use staging, production, or leave unset.`,
  );
}

function resolveApiBaseUrl() {
  // 1) Explicit EXPO_PUBLIC_API_URL from npm scripts / CI / shell
  //    (@expo/env does not overwrite keys already set in process.env)
  if (process.env.EXPO_PUBLIC_API_URL) {
    return normalizeApiBaseUrl(process.env.EXPO_PUBLIC_API_URL);
  }

  // 2) Optional target hint (used by npm scripts as a clear switch)
  const target = (process.env.MAWAHIB_API_TARGET || '').toLowerCase();
  if (target === 'railway') {
    return RAILWAY_API_BASE_URL;
  }
  if (target === 'local') {
    return LOCAL_API_BASE_URL;
  }

  // 3) Default: local Nest (safe for `expo start` without a script)
  return LOCAL_API_BASE_URL;
}

function assertNoPublicServerSecrets() {
  for (const key of Object.keys(process.env)) {
    if (!key.startsWith('EXPO_PUBLIC_')) continue;
    const upper = key.toUpperCase();
    if (
      upper.includes('SECRET') ||
      upper.includes('SERVICE_ROLE') ||
      upper.includes('DATABASE')
    ) {
      throw new Error(
        `Refusing public bundle input ${key}: server secrets must not use EXPO_PUBLIC_*.`,
      );
    }
  }
}

/**
 * Fail closed for explicitly labelled production builds only.
 * Current staging / iPhone X no-push builds leave MAWAHIB_APP_ENV unset.
 * Rejecting known staging fingerprints is a safeguard, not full isolation.
 */
function assertProductionPublicConfig(apiBaseUrl) {
  assertNoPublicServerSecrets();
  if (resolveAppEnv() !== 'production') return;
  if (!process.env.EXPO_PUBLIC_API_URL || isLocalhostApi(apiBaseUrl)) {
    throw new Error(
      'MAWAHIB_APP_ENV=production requires a non-localhost EXPO_PUBLIC_API_URL.',
    );
  }
  if (mentionsStagingApi(apiBaseUrl)) {
    throw new Error(
      'MAWAHIB_APP_ENV=production refuses the known staging API host. ' +
        'Set EXPO_PUBLIC_API_URL to the production Railway service.',
    );
  }
  const supabaseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').trim();
  if (!supabaseUrl || isLocalhostApi(supabaseUrl)) {
    throw new Error(
      'MAWAHIB_APP_ENV=production requires EXPO_PUBLIC_SUPABASE_URL for the production project.',
    );
  }
  if (mentionsStagingProduct(supabaseUrl)) {
    throw new Error(
      'MAWAHIB_APP_ENV=production refuses the known staging product Supabase project.',
    );
  }
}

/**
 * Local device builds set this to `0` so a Personal Team can sign the app.
 * Unset everywhere else, including hosted and production builds, so remote
 * notifications stay enabled. Never put this in a shared env file.
 */
function withoutRemoteNotifications(config) {
  if (process.env.MAWAHIB_IOS_REMOTE_NOTIFICATIONS !== '0') {
    return config;
  }
  return {
    ...config,
    plugins: (config.plugins || []).map((plugin) =>
      plugin === 'expo-notifications'
        ? ['expo-notifications', { enableRemoteNotifications: false }]
        : plugin,
    ),
  };
}

/** @type {import('expo/config').ConfigContext} */
module.exports = ({ config }) => {
  const apiBaseUrl = resolveApiBaseUrl();
  assertProductionPublicConfig(apiBaseUrl);
  return withoutRemoteNotifications({
    ...config,
    extra: {
      ...(config.extra || {}),
      /** Canonical Nest API root including `/api/v1` (no trailing slash). */
      apiBaseUrl,
      /** Logical app environment. Unrelated to Nest NODE_ENV. */
      appEnv: resolveAppEnv(),
    },
  });
};
