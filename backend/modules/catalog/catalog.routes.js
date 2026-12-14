const express = require('express');
const { AppError, asyncHandler, sendOk } = require('../../utils/apiResponse');

function createCatalogRoutes({ repository }) {
  const router = express.Router();

  router.get(
    '/categories',
    asyncHandler(async (req, res) => {
      const brandIdentifier = req.query.brandSlug || req.query.brandId;
      if (!brandIdentifier) {
        throw new AppError(400, 'BRAND_REQUIRED', 'brandSlug or brandId query parameter is required.');
      }
      const brand = await repository.getBrandBySlugOrId(brandIdentifier);
      if (!brand) throw new AppError(404, 'BRAND_NOT_FOUND', 'Brand not found.');
      const categories = await repository.listCategories(brand.id);
      return sendOk(res, categories);
    })
  );

  router.get(
    '/products',
    asyncHandler(async (req, res) => {
      const brandIdentifier = req.query.brandSlug || req.query.brandId;
      if (!brandIdentifier) {
        throw new AppError(400, 'BRAND_REQUIRED', 'brandSlug or brandId query parameter is required.');
      }
      const brand = await repository.getBrandBySlugOrId(brandIdentifier);
      if (!brand) throw new AppError(404, 'BRAND_NOT_FOUND', 'Brand not found.');

      const outletId = req.query.outletId || null;
      if (outletId) {
        const outlet = await repository.getOutletByIdOrCode(outletId);
        if (!outlet || outlet.brand_id !== brand.id) {
          throw new AppError(403, 'BRAND_OUTLET_MISMATCH', 'Outlet does not belong to requested brand.');
        }
      }

      const menu = await repository.getBrandMenuHydrated(brand.id, outletId);
      const availMap = new Map((menu.availability || []).map((a) => [a.product_id, a]));
      const products = menu.products.map((p) => {
        const av = availMap.get(p.id);
        return {
          ...p,
          is_available: av ? av.is_available && av.manual_status !== 'sold_out' : true,
          variants: menu.variants.filter((v) => v.product_id === p.id),
        };
      });
      return sendOk(res, products);
    })
  );

  return router;
}

module.exports = { createCatalogRoutes };
