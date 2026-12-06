/**
 * Public fingerprints of the current shared staging stack.
 * Keep aligned with mawahib-backend/src/config/known-staging.ts.
 */
const STAGING_PRODUCT_SUPABASE_REF = 'mrtsjgrsponzqrzptymg';
const STAGING_STAFF_SUPABASE_REF = 'rjqazivpwvhztgfbqjkq';
const STAGING_API_HOST = 'mawahib-backend-production.up.railway.app';
const STAGING_API_BASE_URL = `https://${STAGING_API_HOST}/api/v1`;
const STAGING_PRODUCT_SUPABASE_URL = `https://${STAGING_PRODUCT_SUPABASE_REF}.supabase.co`;

function isLocalhostApi(url) {
  return /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:|\/|$)/i.test(String(url || ''));
}

function mentionsStagingApi(url) {
  return String(url || '')
    .toLowerCase()
    .includes(STAGING_API_HOST.toLowerCase());
}

function mentionsStagingProduct(url) {
  return String(url || '')
    .toLowerCase()
    .includes(STAGING_PRODUCT_SUPABASE_REF);
}

module.exports = {
  STAGING_PRODUCT_SUPABASE_REF,
  STAGING_STAFF_SUPABASE_REF,
  STAGING_API_HOST,
  STAGING_API_BASE_URL,
  STAGING_PRODUCT_SUPABASE_URL,
  isLocalhostApi,
  mentionsStagingApi,
  mentionsStagingProduct,
};
