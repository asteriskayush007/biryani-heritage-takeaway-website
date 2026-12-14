const { getEnvConfig } = require('../config/env');
const { AppError, asyncHandler } = require('../utils/apiResponse');

/**
 * Resolves brand and optional outlet from params, query, or body,
 * rejecting inactive records, cross-brand origin tampering, and mismatched (outlet.brand_id !== brand.id).
 */
function createBrandContextMiddleware(repository) {
  const resolveBrand = asyncHandler(async (req, _res, next) => {
    const brandIdentifier =
      req.params.brandSlug ||
      req.params.brandId ||
      req.body?.brandId ||
      req.body?.brandSlug ||
      req.query?.brandSlug ||
      req.query?.brandId;

    if (!brandIdentifier) {
      throw new AppError(400, 'BRAND_REQUIRED', 'Brand identifier (brandSlug or brandId) is required.');
    }

    const brand = await repository.getBrandBySlugOrId(brandIdentifier);
    if (!brand || !brand.is_active) {
      throw new AppError(404, 'BRAND_NOT_FOUND', `Brand "${brandIdentifier}" was not found or is inactive.`);
    }

    // Server-side origin isolation: pinned website origins cannot switch into another brand
    const cfg = getEnvConfig();
    const requestOrigin = String(req.headers.origin || '').replace(/\/+$/, '');
    const pinnedBrand = requestOrigin ? cfg.originBrandMap[requestOrigin] : null;
    if (pinnedBrand && pinnedBrand !== brand.slug) {
      throw new AppError(
        403,
        'FORBIDDEN_CROSS_BRAND_ORIGIN',
        `Origin "${requestOrigin}" is restricted to brand "${pinnedBrand}" and cannot access "${brand.slug}".`
      );
    }

    req.brand = brand;
    next();
  });

  const resolveOutlet = ({ required = true } = {}) =>
    asyncHandler(async (req, _res, next) => {
      const outletIdentifier =
        req.params.outletId || req.body?.outletId || req.query?.outletId || null;

      if (!outletIdentifier) {
        if (!required) return next();
        throw new AppError(400, 'OUTLET_REQUIRED', 'Outlet identifier (outletId) is required.');
      }

      const outlet = await repository.getOutletByIdOrCode(outletIdentifier);
      if (!outlet || !outlet.is_active) {
        throw new AppError(404, 'OUTLET_NOT_FOUND', `Outlet "${outletIdentifier}" was not found.`);
      }

      if (req.brand && outlet.brand_id !== req.brand.id) {
        throw new AppError(
          403,
          'BRAND_OUTLET_MISMATCH',
          `Outlet "${outlet.name}" does not belong to brand "${req.brand.name}".`
        );
      }

      req.outlet = outlet;
      if (!req.brand) {
        req.brand = await repository.getBrandBySlugOrId(outlet.brand_id);
      }
      next();
    });

  return {
    resolveBrand,
    resolveOutlet,
  };
}

module.exports = {
  createBrandContextMiddleware,
};
