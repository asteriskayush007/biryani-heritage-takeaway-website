const { verifySupabaseUserJwt } = require('../config/supabase');
const { getEnvConfig } = require('../config/env');
const { AppError, asyncHandler } = require('../utils/apiResponse');
const { timingSafeEqualString } = require('../utils/crypto');
const { verifyEnvAdminToken } = require('../services/envAdminAuth');

function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function verifyPrinterApiKey(req, res, next) {
  const cfg = getEnvConfig();
  const apiKey = String(req.headers['x-printer-api-key'] || '');

  if (!cfg.printerApiKey || !timingSafeEqualString(apiKey, cfg.printerApiKey)) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized. Invalid or missing printer API key.',
    });
  }

  const rawOutlets = String(req.headers['x-printer-outlet-ids'] || '');
  req.printerOutletIds = rawOutlets
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return next();
}

function userCanAccessBrand(auth, brandId) {
  if (!auth || !brandId) return false;
  if (auth.isSuperAdmin || auth.hasGlobalBrandScope) return true;
  return (auth.assignments || []).some(
    (a) => a.is_active && a.brand_id === brandId
  );
}

function userCanAccessOutlet(auth, outletId, outletBrandId) {
  if (!auth || !outletId) return false;
  if (auth.isSuperAdmin || auth.hasGlobalBrandScope) return true;
  return (auth.assignments || []).some((a) => {
    if (!a.is_active) return false;
    if (a.outlet_id === outletId) return true;
    if (a.brand_id && a.outlet_id === null && outletBrandId && a.brand_id === outletBrandId) {
      return true;
    }
    return false;
  });
}

function createAuthMiddleware({ repository, verifyJwt = verifySupabaseUserJwt }) {
  async function resolveAuthFromRequest(req) {
    const token = extractBearerToken(req);
    if (!token) return null;

    if (token.startsWith('fop_adm.')) {
      return verifyEnvAdminToken(token);
    }

    const authUser = await verifyJwt(token);
    if (!authUser) return null;
    const ctx = await repository.getOperatorAuthContext(authUser.id);
    return {
      token,
      user: authUser,
      ...ctx,
    };
  }

  const optionalAuth = asyncHandler(async (req, _res, next) => {
    const token = extractBearerToken(req);
    if (token) {
      req.auth = await resolveAuthFromRequest(req);
    }
    next();
  });

  const requireAuth = asyncHandler(async (req, _res, next) => {
    const auth = await resolveAuthFromRequest(req);
    if (!auth) {
      throw new AppError(401, 'UNAUTHORIZED', 'Valid Bearer authentication token is required.');
    }
    req.auth = auth;
    next();
  });

  const requireCustomer = asyncHandler(async (req, _res, next) => {
    const auth = req.auth || (await resolveAuthFromRequest(req));
    if (!auth) {
      throw new AppError(401, 'UNAUTHORIZED', 'Customer authentication is required.');
    }
    if (!auth.customer) {
      auth.customer = await repository.getOrCreateCustomerByPhone({
        phone: auth.user.phone || '',
        authUserId: auth.user.id,
        email: auth.user.email || '',
        fullName: auth.user.user_metadata?.full_name || '',
      });
    }
    req.auth = auth;
    next();
  });

  function requirePermission(permissionCode, { scope = 'none' } = {}) {
    return asyncHandler(async (req, _res, next) => {
      if (!req.auth) {
        const auth = await resolveAuthFromRequest(req);
        if (!auth) {
          throw new AppError(401, 'UNAUTHORIZED', 'Operator authentication required.');
        }
        req.auth = auth;
      }

      const allowed =
        req.auth.isSuperAdmin || (req.auth.permissions || []).includes(permissionCode);
      if (!allowed) {
        throw new AppError(
          403,
          'FORBIDDEN_PERMISSION',
          `Missing required permission: ${permissionCode}`
        );
      }

      if (scope === 'brand') {
        const brandId = req.brand?.id || req.params.brandId || req.body?.brandId;
        if (!brandId || !userCanAccessBrand(req.auth, brandId)) {
          throw new AppError(403, 'FORBIDDEN_BRAND', 'You do not have access to this brand.');
        }
      }

      if (scope === 'outlet') {
        const outletId = req.outlet?.id || req.params.outletId || req.body?.outletId;
        const outletBrandId = req.outlet?.brand_id || req.brand?.id || req.body?.brandId;
        if (!outletId || !userCanAccessOutlet(req.auth, outletId, outletBrandId)) {
          throw new AppError(403, 'FORBIDDEN_OUTLET', 'You do not have access to this outlet.');
        }
      }

      next();
    });
  }

  return {
    optionalAuth,
    requireAuth,
    requireCustomer,
    requirePermission,
  };
}

module.exports = {
  extractBearerToken,
  verifyPrinterApiKey,
  userCanAccessBrand,
  userCanAccessOutlet,
  createAuthMiddleware,
};
