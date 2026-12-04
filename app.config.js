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
const LOCAL_API_BASE_URL = 'http://localhost:3000/api/v1';
const RAILWAY_API_BASE_URL =
  'https://mawahib-backend-production.up.railway.app/api/v1';

function normalizeApiBaseUrl(raw) {
  if (typeof raw !== 'string') {
    return LOCAL_API_BASE_URL;
  }
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : LOCAL_API_BASE_URL;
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
module.exports = ({ config }) =>
  withoutRemoteNotifications({
    ...config,
    extra: {
      ...(config.extra || {}),
      /** Canonical Nest API root including `/api/v1` (no trailing slash). */
      apiBaseUrl: resolveApiBaseUrl(),
    },
  });
