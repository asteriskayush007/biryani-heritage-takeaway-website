const { createClient } = require('@supabase/supabase-js');
const { getEnvConfig } = require('./env');

let cachedAdminClient = null;

function isSupabaseServerConfigured() {
  const cfg = getEnvConfig();
  return Boolean(cfg.supabaseUrl && cfg.supabaseServiceRoleKey);
}

/**
 * Returns the singleton server-only Supabase admin client (service_role).
 * NEVER expose this client or its key to frontend applications.
 */
function getSupabaseAdmin() {
  const cfg = getEnvConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseServiceRoleKey) {
    throw new Error(
      'Supabase server configuration missing: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.'
    );
  }
  if (!cachedAdminClient) {
    cachedAdminClient = createClient(cfg.supabaseUrl, cfg.supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return cachedAdminClient;
}

/**
 * Creates a fresh, ephemeral Supabase client for auth mutations
 * (signInWithPassword, signInWithOtp, verifyOtp) so in-memory user sessions
 * never overwrite the singleton service_role client's Authorization header.
 */
function createSupabaseAuthClient() {
  const cfg = getEnvConfig();
  if (!cfg.supabaseUrl || (!cfg.supabaseAnonKey && !cfg.supabaseServiceRoleKey)) {
    throw new Error(
      'Supabase auth configuration missing: SUPABASE_URL and key are required.'
    );
  }
  return createClient(cfg.supabaseUrl, cfg.supabaseServiceRoleKey || cfg.supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Verifies a Supabase end-user JWT via Supabase Auth server API.
 */
async function verifySupabaseUserJwt(accessToken) {
  const client = getSupabaseAdmin();
  const { data, error } = await client.auth.getUser(accessToken);
  if (error || !data || !data.user) {
    return null;
  }
  return data.user;
}

module.exports = {
  isSupabaseServerConfigured,
  getSupabaseAdmin,
  createSupabaseAuthClient,
  verifySupabaseUserJwt,
};
