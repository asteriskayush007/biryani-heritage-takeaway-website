const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { timingSafeEqualString } = require('../utils/crypto');

const ENV_FILE_PATH = path.join(__dirname, '..', '.env');
const TOKEN_PREFIX = 'fop_adm.';

const ALL_ADMIN_PERMISSIONS = [
  'dashboard:view',
  'brands:manage',
  'outlets:manage',
  'orders:manage',
  'menu:manage',
  'availability:manage',
  'inventory:manage',
  'offers:manage',
  'payments:view',
  'payments:refund',
  'customers:view',
  'analytics:view',
  'staff:manage',
  'settings:manage',
  'printer:dispatch',
  'auth:manage',
];

/**
 * Reads the latest server .env file so editing ADMIN_EMAIL / ADMIN_PASSWORD
 * updates server verification immediately without stale process cache.
 */
function readRuntimeEnv(envFilePath = ENV_FILE_PATH) {
  if (process.env.NODE_ENV === 'test' && !process.env.ADMIN_ENV_FILE) {
    return process.env;
  }

  const targetPath = process.env.ADMIN_ENV_FILE || envFilePath;
  try {
    if (fs.existsSync(targetPath)) {
      const parsed = dotenv.parse(fs.readFileSync(targetPath, 'utf8'));
      return { ...process.env, ...parsed };
    }
  } catch {
    // Fall back to process.env if .env cannot be read
  }
  return process.env;
}

function getEnvAdminConfig(envFilePath) {
  const env = readRuntimeEnv(envFilePath);
  const email = String(env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(env.ADMIN_PASSWORD || '');
  const fullName = String(env.ADMIN_NAME || 'FoodOps Super Admin').trim() || 'FoodOps Super Admin';
  const sessionSecret = String(env.ADMIN_SESSION_SECRET || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  return {
    configured: Boolean(email && password && sessionSecret),
    email,
    password,
    fullName,
    sessionSecret,
  };
}

function computePasswordVersion(email, password, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(`v1:${email}:${password}`)
    .digest('hex')
    .slice(0, 16);
}

function signPayload(payloadB64, secret) {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

function verifyEnvAdminCredentials(emailInput, passwordInput, envFilePath) {
  const cfg = getEnvAdminConfig(envFilePath);
  if (!cfg.configured) {
    return { configured: false, matched: false, config: cfg };
  }

  const normalizedEmail = String(emailInput || '').trim().toLowerCase();
  const password = String(passwordInput || '');

  const emailMatched = timingSafeEqualString(normalizedEmail, cfg.email);
  const passwordMatched = timingSafeEqualString(password, cfg.password);

  return {
    configured: true,
    matched: emailMatched && passwordMatched,
    config: cfg,
  };
}

function issueEnvAdminToken({ rememberSession = true } = {}, envFilePath) {
  const cfg = getEnvAdminConfig(envFilePath);
  if (!cfg.configured) {
    throw new Error('Server .env admin authentication is not configured.');
  }

  const expiresIn = rememberSession ? 7 * 24 * 60 * 60 : 8 * 60 * 60;
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: 'env-super-admin',
    email: cfg.email,
    name: cfg.fullName,
    role: 'super_admin',
    pv: computePasswordVersion(cfg.email, cfg.password, cfg.sessionSecret),
    iat: nowSec,
    exp: nowSec + expiresIn,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64, cfg.sessionSecret);
  return {
    accessToken: `${TOKEN_PREFIX}${payloadB64}.${sig}`,
    expiresIn,
    user: {
      id: 'env-super-admin',
      email: cfg.email,
      fullName: cfg.fullName,
      role: 'super_admin',
      brandScopes: ['tbh', 'bawaal', 'crave-it'],
      outletScopes: 'all',
      permissions: ALL_ADMIN_PERMISSIONS,
    },
  };
}

function verifyEnvAdminToken(token, envFilePath) {
  if (typeof token !== 'string' || !token.startsWith(TOKEN_PREFIX)) {
    return null;
  }

  const cfg = getEnvAdminConfig(envFilePath);
  if (!cfg.configured) return null;

  const rest = token.slice(TOKEN_PREFIX.length);
  const dotIdx = rest.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = rest.slice(0, dotIdx);
  const sig = rest.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return null;

  const expectedSig = signPayload(payloadB64, cfg.sessionSecret);
  if (!timingSafeEqualString(sig, expectedSig)) {
    return null;
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload || typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    return null;
  }

  // Invalidates issued tokens immediately when ADMIN_EMAIL or ADMIN_PASSWORD changes in .env
  const currentPv = computePasswordVersion(cfg.email, cfg.password, cfg.sessionSecret);
  if (!timingSafeEqualString(String(payload.pv || ''), currentPv)) {
    return null;
  }

  return {
    token,
    user: {
      id: 'env-super-admin',
      email: cfg.email,
      phone: null,
      user_metadata: { full_name: cfg.fullName },
    },
    profile: {
      id: 'env-super-admin',
      email: cfg.email,
      full_name: cfg.fullName,
    },
    customer: null,
    assignments: [
      {
        brand_id: null,
        outlet_id: null,
        is_active: true,
        roles: { code: 'super_admin' },
      },
    ],
    roleCodes: ['super_admin'],
    permissions: ALL_ADMIN_PERMISSIONS,
    isSuperAdmin: true,
    hasGlobalBrandScope: true,
    authMode: 'env_admin',
  };
}

module.exports = {
  ALL_ADMIN_PERMISSIONS,
  getEnvAdminConfig,
  verifyEnvAdminCredentials,
  issueEnvAdminToken,
  verifyEnvAdminToken,
};
