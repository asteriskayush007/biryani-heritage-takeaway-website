const express = require('express');
const { AppError, asyncHandler, sendOk } = require('../../utils/apiResponse');
const { userCanAccessOutlet } = require('../../middleware/auth');
const {
  soldOutToggleSchema,
  inventoryItemCreateSchema,
  inventoryItemPatchSchema,
  reorderCreateSchema,
} = require('../../middleware/validateOrder');

function createInventoryRoutes({ repository, authMw, brandCtx }) {
  const router = express.Router();

  // Outlet-isolated inventory & availability read
  router.get(
    '/outlets/:outletId/availability',
    brandCtx.resolveOutlet({ required: true }),
    asyncHandler(async (req, res) => {
      const menu = await repository.getBrandMenuHydrated(req.outlet.brand_id, req.outlet.id);
      return sendOk(res, {
        outletId: req.outlet.id,
        brandId: req.outlet.brand_id,
        availability: menu.availability,
      });
    })
  );

  // Outlet-isolated Sold Out availability history
  router.get(
    '/outlets/:outletId/sold-out-history',
    authMw.requireAuth,
    brandCtx.resolveOutlet({ required: true }),
    authMw.requirePermission('availability:manage', { scope: 'outlet' }),
    asyncHandler(async (req, res) => {
      const history = await repository.listSoldOutHistory(req.outlet.id, 100);
      return sendOk(res, history);
    })
  );

  // Outlet-isolated Sold Out toggle (protected by permission + outlet ownership)
  router.post(
    '/outlets/:outletId/sold-out',
    authMw.requireAuth,
    brandCtx.resolveOutlet({ required: true }),
    authMw.requirePermission('availability:manage', { scope: 'outlet' }),
    asyncHandler(async (req, res) => {
      const parsed = soldOutToggleSchema.parse(req.body);
      const menu = await repository.getBrandMenuHydrated(req.outlet.brand_id, req.outlet.id);
      const belongs = (menu.products || []).some((p) => p.id === parsed.productId);
      if (!belongs) {
        throw new AppError(
          403,
          'CROSS_BRAND_PRODUCT_FORBIDDEN',
          'Product does not belong to the outlet brand.'
        );
      }

      const updated = await repository.setOutletProductAvailability({
        outletId: req.outlet.id,
        brandId: req.outlet.brand_id,
        productId: parsed.productId,
        isAvailable: parsed.isAvailable,
        manualStatus: parsed.manualStatus,
        reason: parsed.reason,
        actorUserId: req.auth.user.id,
      });

      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'TOGGLE_SOLD_OUT',
        targetTable: 'outlet_product_availability',
        targetId: `${req.outlet.id}:${parsed.productId}`,
        brandId: req.outlet.brand_id,
        outletId: req.outlet.id,
        newData: updated,
      });

      return sendOk(res, updated);
    })
  );

  // Outlet-isolated Stock / Inventory CRUD
  router.get(
    '/outlets/:outletId/items',
    authMw.requireAuth,
    brandCtx.resolveOutlet({ required: true }),
    authMw.requirePermission('inventory:manage', { scope: 'outlet' }),
    asyncHandler(async (req, res) => {
      const items = await repository.listOutletInventoryItems(req.outlet.id);
      return sendOk(res, items);
    })
  );

  router.post(
    '/outlets/:outletId/items',
    authMw.requireAuth,
    brandCtx.resolveOutlet({ required: true }),
    authMw.requirePermission('inventory:manage', { scope: 'outlet' }),
    asyncHandler(async (req, res) => {
      const parsed = inventoryItemCreateSchema.parse(req.body);
      const created = await repository.createOutletInventoryItem({
        brandId: req.outlet.brand_id,
        outletId: req.outlet.id,
        sku: parsed.sku,
        name: parsed.name,
        unit: parsed.unit,
        currentQty: parsed.currentQty,
        reorderThreshold: parsed.reorderThreshold,
      });
      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'CREATE_INVENTORY_ITEM',
        targetTable: 'outlet_inventory_items',
        targetId: created.id,
        brandId: req.outlet.brand_id,
        outletId: req.outlet.id,
        newData: created,
      });
      return sendOk(res, created, 201);
    })
  );

  router.patch(
    '/items/:itemId',
    authMw.requireAuth,
    authMw.requirePermission('inventory:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const parsed = inventoryItemPatchSchema.parse(req.body);
      const existing = await repository.getInventoryItemById(req.params.itemId);
      if (!existing) throw new AppError(404, 'INVENTORY_ITEM_NOT_FOUND', 'Inventory item not found.');
      if (!userCanAccessOutlet(req.auth, existing.outlet_id, existing.brand_id)) {
        throw new AppError(403, 'FORBIDDEN_OUTLET', 'You do not have access to this outlet inventory.');
      }

      const updated = await repository.updateOutletInventoryItem(existing.id, parsed);
      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'UPDATE_INVENTORY_STOCK',
        targetTable: 'outlet_inventory_items',
        targetId: existing.id,
        brandId: existing.brand_id,
        outletId: existing.outlet_id,
        oldData: existing,
        newData: updated,
      });
      return sendOk(res, updated);
    })
  );

  router.get(
    '/outlets/:outletId/reorders',
    authMw.requireAuth,
    brandCtx.resolveOutlet({ required: true }),
    authMw.requirePermission('inventory:manage', { scope: 'outlet' }),
    asyncHandler(async (req, res) => {
      const reorders = await repository.listOutletReorders(req.outlet.id);
      return sendOk(res, reorders);
    })
  );

  router.post(
    '/outlets/:outletId/reorders',
    authMw.requireAuth,
    brandCtx.resolveOutlet({ required: true }),
    authMw.requirePermission('inventory:manage', { scope: 'outlet' }),
    asyncHandler(async (req, res) => {
      const parsed = reorderCreateSchema.parse(req.body);
      const item = await repository.getInventoryItemById(parsed.inventoryItemId);
      if (!item || item.outlet_id !== req.outlet.id) {
        throw new AppError(403, 'FORBIDDEN_OUTLET_ITEM', 'Inventory item does not belong to this outlet.');
      }
      const created = await repository.createOutletReorder({
        brandId: req.outlet.brand_id,
        outletId: req.outlet.id,
        inventoryItemId: parsed.inventoryItemId,
        requestedQty: parsed.requestedQty,
        notes: parsed.notes,
        requestedBy: req.auth.user.id,
      });
      return sendOk(res, created, 201);
    })
  );

  return router;
}

module.exports = { createInventoryRoutes };
