const express = require('express');
const { AppError, asyncHandler, sendOk } = require('../../utils/apiResponse');
const { offerUpsertSchema, offerStatusPatchSchema } = require('../../middleware/validateOrder');

function createOffersRoutes({ repository, authMw }) {
  const router = express.Router();

  // Storefront active offers applicable to a specific brand / outlet
  router.get(
    '/applicable',
    asyncHandler(async (req, res) => {
      const brandIdentifier = req.query.brandSlug || req.query.brandId;
      const outletIdentifier = req.query.outletId;

      const offers = await repository.listOffers({ status: 'active' });
      const brand = brandIdentifier ? await repository.getBrandBySlugOrId(brandIdentifier) : null;
      const outlet = outletIdentifier ? await repository.getOutletByIdOrCode(outletIdentifier) : null;

      if (brand && outlet && outlet.brand_id !== brand.id) {
        throw new AppError(403, 'BRAND_OUTLET_MISMATCH', 'Outlet does not belong to selected brand.');
      }

      const today = new Date().toISOString().slice(0, 10);
      const visible = offers.filter((offer) => {
        if (offer.start_date && String(offer.start_date) > today) return false;
        if (offer.end_date && String(offer.end_date) < today) return false;
        if (brand && offer.brand_scope_mode !== 'all') {
          const targeted = (offer.brand_targets || []).some((b) => b.brand_id === brand.id);
          if (!targeted) return false;
        }
        if (outlet) {
          const targets = offer.outlet_targets || [];
          if (targets.some((o) => o.outlet_id === outlet.id && o.target_mode === 'exclude')) {
            return false;
          }
          if (
            offer.outlet_scope_mode === 'selected' &&
            !targets.some((o) => o.outlet_id === outlet.id && o.target_mode === 'include')
          ) {
            return false;
          }
        }
        return true;
      });

      return sendOk(res, visible);
    })
  );

  // Admin: Independent Global Offers listing (NOT restricted to active outlet workspace)
  router.get(
    '/',
    authMw.requireAuth,
    authMw.requirePermission('offers:manage', { scope: 'none' }),
    asyncHandler(async (_req, res) => {
      const offers = await repository.listOffers();
      return sendOk(res, offers);
    })
  );

  // Admin: Cross-offer redemption analytics summary
  router.get(
    '/analytics/summary',
    authMw.requireAuth,
    authMw.requirePermission('offers:manage', { scope: 'none' }),
    asyncHandler(async (_req, res) => {
      const [offers, redemptions] = await Promise.all([
        repository.listOffers(),
        repository.listOfferRedemptions(null, 500),
      ]);

      const byOffer = offers.map((offer) => {
        const rows = redemptions.filter((r) => r.offer_id === offer.id);
        const totalDiscountPaise = rows.reduce((sum, r) => sum + Number(r.discount_paise || 0), 0);
        return {
          offerId: offer.id,
          internalCode: offer.internal_code,
          name: offer.name,
          status: offer.status,
          redemptionsCount: rows.length,
          totalDiscountPaise,
        };
      });

      return sendOk(res, {
        totalRedemptions: redemptions.length,
        totalDiscountPaise: redemptions.reduce((sum, r) => sum + Number(r.discount_paise || 0), 0),
        byOffer,
        recentRedemptions: redemptions.slice(0, 50),
      });
    })
  );

  // Admin: Single offer redemptions breakdown
  router.get(
    '/:offerId/redemptions',
    authMw.requireAuth,
    authMw.requirePermission('offers:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const offer = await repository.getOfferByCodeOrId(req.params.offerId);
      if (!offer) throw new AppError(404, 'OFFER_NOT_FOUND', 'Offer not found.');
      const rows = await repository.listOfferRedemptions(offer.id, 100);
      return sendOk(res, { offer, redemptions: rows });
    })
  );

  // Admin: Create independent Global Offer (central backend validated)
  router.post(
    '/',
    authMw.requireAuth,
    authMw.requirePermission('offers:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const parsed = offerUpsertSchema.parse(req.body);
      if (parsed.endDate < parsed.startDate) {
        throw new AppError(400, 'INVALID_VALIDITY_DATES', 'End date must be on or after start date.');
      }
      if (parsed.brandScopeMode === 'specific' && parsed.brandIds.length === 0) {
        throw new AppError(400, 'BRAND_TARGET_REQUIRED', 'Select at least one brand when targeting specific brands.');
      }

      const created = await repository.createOffer(parsed, req.auth.user.id);
      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'CREATE_GLOBAL_OFFER',
        targetTable: 'global_offers',
        targetId: created.id,
        newData: created,
      });

      return sendOk(res, created, 201);
    })
  );

  // Admin: Edit Global Offer & Targeting Rules
  router.patch(
    '/:offerId',
    authMw.requireAuth,
    authMw.requirePermission('offers:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const existing = await repository.getOfferByCodeOrId(req.params.offerId);
      if (!existing) throw new AppError(404, 'OFFER_NOT_FOUND', 'Offer not found.');
      const parsed = offerUpsertSchema.partial().parse(req.body);
      const start = parsed.startDate ?? existing.start_date;
      const end = parsed.endDate ?? existing.end_date;
      if (end < start) {
        throw new AppError(400, 'INVALID_VALIDITY_DATES', 'End date must be on or after start date.');
      }

      const updated = await repository.updateOffer(existing.id, parsed, req.auth.user.id);
      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'UPDATE_GLOBAL_OFFER',
        targetTable: 'global_offers',
        targetId: existing.id,
        oldData: existing,
        newData: updated,
      });

      return sendOk(res, updated);
    })
  );

  // Admin: Pause / Resume / Activate / Archive Global Offer
  router.patch(
    '/:offerId/status',
    authMw.requireAuth,
    authMw.requirePermission('offers:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const parsed = offerStatusPatchSchema.parse(req.body);
      const existing = await repository.getOfferByCodeOrId(req.params.offerId);
      if (!existing) throw new AppError(404, 'OFFER_NOT_FOUND', 'Offer not found.');

      const updated = await repository.updateOfferStatus(existing.id, parsed.status, req.auth.user.id);
      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'UPDATE_GLOBAL_OFFER_STATUS',
        targetTable: 'global_offers',
        targetId: existing.id,
        oldData: { status: existing.status },
        newData: { status: parsed.status },
      });

      return sendOk(res, updated);
    })
  );

  return router;
}

module.exports = { createOffersRoutes };
