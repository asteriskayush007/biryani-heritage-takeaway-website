const express = require('express');
const { AppError, asyncHandler, sendOk } = require('../../utils/apiResponse');

function createOutletsRoutes({ repository, brandCtx }) {
  const router = express.Router();

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      let brandId = null;
      if (req.query.brandSlug || req.query.brandId) {
        const brand = await repository.getBrandBySlugOrId(req.query.brandSlug || req.query.brandId);
        if (!brand) {
          throw new AppError(404, 'BRAND_NOT_FOUND', 'Brand not found.');
        }
        brandId = brand.id;
      }
      const outlets = await repository.listOutlets({ brandId });
      return sendOk(res, outlets);
    })
  );

  router.get(
    '/serviceable',
    brandCtx.resolveBrand,
    asyncHandler(async (req, res) => {
      const pincode = String(req.query.pincode || '').trim();
      const outlets = await repository.listOutlets({ brandId: req.brand.id });
      const enriched = [];

      for (const outlet of outlets) {
        const [areas, hours] = await Promise.all([
          repository.listOutletServiceAreas(outlet.id),
          repository.listOutletHours(outlet.id),
        ]);
        const matchedArea = pincode ? areas.find((a) => a.pincode === pincode) : areas[0] || null;
        if (!pincode || matchedArea || outlet.pincode === pincode) {
          enriched.push({
            ...outlet,
            matchedArea,
            operatingHours: hours,
          });
        }
      }

      return sendOk(res, { brand: req.brand, outlets: enriched });
    })
  );

  return router;
}

module.exports = { createOutletsRoutes };
