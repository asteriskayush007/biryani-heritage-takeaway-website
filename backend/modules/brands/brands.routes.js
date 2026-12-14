const express = require('express');
const { getBrandRazorpayCredentials } = require('../../config/env');
const { asyncHandler, sendOk } = require('../../utils/apiResponse');

function createBrandsRoutes({ repository, brandCtx }) {
  const router = express.Router();

  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      const brands = await repository.listBrands();
      return sendOk(res, brands);
    })
  );

  router.get(
    '/:brandSlug/outlets',
    brandCtx.resolveBrand,
    asyncHandler(async (req, res) => {
      const outlets = await repository.listOutlets({ brandId: req.brand.id });
      return sendOk(res, outlets);
    })
  );

  router.get(
    '/:brandSlug/config',
    brandCtx.resolveBrand,
    asyncHandler(async (req, res) => {
      const [outlets, paymentConfig] = await Promise.all([
        repository.listOutlets({ brandId: req.brand.id }),
        repository.getBrandPaymentConfig(req.brand.id, 'razorpay'),
      ]);

      const envCreds = getBrandRazorpayCredentials(req.brand.slug);
      // ONLY return public keyId; NEVER expose keySecret or webhookSecret
      const publicKeyId = paymentConfig?.public_key_id || envCreds.keyId || null;

      return sendOk(res, {
        brand: req.brand,
        outlets,
        payment: {
          provider: 'razorpay',
          publicKeyId,
          codEnabled: paymentConfig ? paymentConfig.cod_enabled : true,
          upiEnabled: paymentConfig ? paymentConfig.upi_enabled : true,
          cardEnabled: paymentConfig ? paymentConfig.card_enabled : true,
        },
      });
    })
  );

  router.get(
    '/:brandSlug/menu',
    brandCtx.resolveBrand,
    brandCtx.resolveOutlet({ required: false }),
    asyncHandler(async (req, res) => {
      const vegOnly = req.query.vegOnly === 'true';
      const menu = await repository.getBrandMenuHydrated(
        req.brand.id,
        req.outlet ? req.outlet.id : null
      );

      const availMap = new Map((menu.availability || []).map((a) => [a.product_id, a]));
      const variantsByProd = new Map();
      for (const v of menu.variants) {
        const list = variantsByProd.get(v.product_id) || [];
        list.push(v);
        variantsByProd.set(v.product_id, list);
      }
      const imagesByProd = new Map();
      for (const img of menu.images || []) {
        const list = imagesByProd.get(img.product_id) || [];
        list.push(img);
        imagesByProd.set(img.product_id, list);
      }
      const addonLinksByProd = new Map();
      for (const link of menu.productAddonLinks || []) {
        const list = addonLinksByProd.get(link.product_id) || [];
        list.push(link.addon_group_id);
        addonLinksByProd.set(link.product_id, list);
      }

      const products = menu.products
        .filter((p) => (!vegOnly ? true : p.is_veg === true))
        .map((p) => {
          const av = availMap.get(p.id);
          return {
            ...p,
            is_available: av ? av.is_available && av.manual_status !== 'sold_out' : true,
            manual_status: av ? av.manual_status : 'in_stock',
            price_override_paise: av ? av.price_override_paise : null,
            variants: variantsByProd.get(p.id) || [],
            images: imagesByProd.get(p.id) || [],
            addon_group_ids: addonLinksByProd.get(p.id) || [],
          };
        });

      return sendOk(res, {
        brand: req.brand,
        outlet: req.outlet || null,
        categories: menu.categories,
        products,
        addonGroups: menu.addonGroups,
        addons: menu.addons,
      });
    })
  );

  return router;
}

module.exports = { createBrandsRoutes };
