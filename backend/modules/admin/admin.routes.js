const express = require('express');
const { AppError, asyncHandler, sendOk } = require('../../utils/apiResponse');
const {
  orderTransitionSchema,
  staffCreateSchema,
  staffPatchSchema,
  outletSettingsPatchSchema,
  outletCreateSchema,
} = require('../../middleware/validateOrder');
const { userCanAccessBrand, userCanAccessOutlet } = require('../../middleware/auth');
const { createAdminCatalogRoutes } = require('./adminCatalog.routes');

function maskPhone(phone) {
  const raw = String(phone || '').trim();
  if (raw.length <= 4) return '****';
  return `${'*'.repeat(Math.max(0, raw.length - 4))}${raw.slice(-4)}`;
}

function shapeAdminOrder(order, canViewCustomerPii) {
  if (canViewCustomerPii) return order;
  const addr = order.address_snapshot || {};
  return {
    ...order,
    address_snapshot: {
      recipientName: addr.recipientName || addr.name || 'Customer',
      recipientPhone: addr.recipientPhone || addr.phone ? maskPhone(addr.recipientPhone || addr.phone) : '',
      area: addr.area || '',
      city: addr.city || '',
      piiMasked: true,
    },
  };
}

function createAdminRoutes({ repository, orderService, authMw, brandCtx }) {
  const router = express.Router();

  router.use(authMw.requireAuth);

  // Mount Category, Product, Variant & Addon CRUD routes
  router.use('/', createAdminCatalogRoutes({ repository, authMw, brandCtx }));

  // Scoped Orders Directory (rejects unauthorized brand/outlet requests server-side + role-based PII masking)
  router.get(
    '/orders',
    brandCtx.resolveBrand,
    brandCtx.resolveOutlet({ required: false }),
    authMw.requirePermission('orders:manage', { scope: 'brand' }),
    asyncHandler(async (req, res) => {
      if (req.outlet && !userCanAccessOutlet(req.auth, req.outlet.id, req.brand.id)) {
        throw new AppError(403, 'FORBIDDEN_OUTLET', 'You do not have access to this outlet.');
      }

      const targetOutletId = req.outlet?.id || null;
      const orders = await repository.listOrders({
        brandId: req.brand.id,
        outletId: targetOutletId,
        status: req.query.status || null,
        limit: 100,
      });

      const canViewCustomerPii =
        req.auth.isSuperAdmin || (req.auth.permissions || []).includes('customers:view');

      const filtered = orders
        .filter((o) => userCanAccessOutlet(req.auth, o.outlet_id, o.brand_id))
        .map((o) => shapeAdminOrder(o, canViewCustomerPii));

      return sendOk(res, filtered);
    })
  );

  // Order Lifecycle Transition (server-enforced state machine + outlet check)
  router.post(
    '/orders/:orderId/transition',
    asyncHandler(async (req, res) => {
      const parsed = orderTransitionSchema.parse(req.body);
      const order = await repository.getOrderById(req.params.orderId);
      if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');

      const hasPerm =
        req.auth.isSuperAdmin || (req.auth.permissions || []).includes('orders:manage');
      if (!hasPerm || !userCanAccessOutlet(req.auth, order.outlet_id, order.brand_id)) {
        throw new AppError(403, 'FORBIDDEN_OUTLET', 'Not authorized to manage orders for this outlet.');
      }

      const updated = await orderService.transitionOrderStatus({
        orderId: order.id,
        nextStatus: parsed.nextStatus,
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        note: parsed.note,
      });

      return sendOk(res, updated);
    })
  );

  // Manual Thermal Reprint Trigger
  router.post(
    '/orders/:orderId/reprint',
    asyncHandler(async (req, res) => {
      const order = await repository.getOrderById(req.params.orderId);
      if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');

      const hasPerm =
        req.auth.isSuperAdmin ||
        (req.auth.permissions || []).includes('printer:dispatch') ||
        (req.auth.permissions || []).includes('orders:manage');
      if (!hasPerm || !userCanAccessOutlet(req.auth, order.outlet_id, order.brand_id)) {
        throw new AppError(403, 'FORBIDDEN_OUTLET', 'Not authorized to reprint for this outlet.');
      }

      await orderService.dispatchApprovedOrderEffects(order, null, { notifyConfirmed: false });
      return sendOk(res, { queued: true, orderId: order.order_number });
    })
  );

  // Payments & Refunds Overview (never returns secret keys)
  router.get(
    '/payments',
    authMw.requirePermission('payments:view', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const brandIdentifier = req.query.brandSlug || req.query.brandId;
      const outletId = req.query.outletId || null;

      let brandIds = null;
      if (brandIdentifier) {
        const brand = await repository.getBrandBySlugOrId(brandIdentifier);
        if (!brand) throw new AppError(404, 'BRAND_NOT_FOUND', 'Brand not found.');
        if (!userCanAccessBrand(req.auth, brand.id)) {
          throw new AppError(403, 'FORBIDDEN_BRAND', 'You do not have access to this brand.');
        }
        brandIds = [brand.id];
      } else if (!req.auth.isSuperAdmin && !req.auth.hasGlobalBrandScope) {
        brandIds = [...new Set((req.auth.assignments || []).map((a) => a.brand_id).filter(Boolean))];
      }

      const data = await repository.listPaymentOverview({ brandIds, outletId });
      return sendOk(res, data);
    })
  );

  // Sales Reports (by brand, by outlet, date-wise)
  router.get(
    '/reports/sales',
    authMw.requirePermission('analytics:view', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const brandIdentifier = req.query.brandSlug || req.query.brandId;
      const outletId = req.query.outletId || null;
      const from = req.query.from || null;
      const to = req.query.to || null;

      let brandIds = null;
      if (brandIdentifier) {
        const brand = await repository.getBrandBySlugOrId(brandIdentifier);
        if (!brand) throw new AppError(404, 'BRAND_NOT_FOUND', 'Brand not found.');
        if (!userCanAccessBrand(req.auth, brand.id)) {
          throw new AppError(403, 'FORBIDDEN_BRAND', 'You do not have access to this brand.');
        }
        brandIds = [brand.id];
      } else if (!req.auth.isSuperAdmin && !req.auth.hasGlobalBrandScope) {
        brandIds = [...new Set((req.auth.assignments || []).map((a) => a.brand_id).filter(Boolean))];
      }

      const [brands, outlets, rawOrders] = await Promise.all([
        repository.listBrands({ includeInactive: true }),
        repository.listOutlets({ includeInactive: true }),
        repository.listSalesReportOrders({ brandIds, outletId, from, to }),
      ]);

      const scopedOrders = rawOrders.filter((o) =>
        userCanAccessOutlet(req.auth, o.outlet_id, o.brand_id)
      );

      const brandMap = new Map(brands.map((b) => [b.id, b]));
      const outletMap = new Map(outlets.map((o) => [o.id, o]));

      const byBrandMap = new Map();
      const byOutletMap = new Map();
      const byDateMap = new Map();

      let totalRevenuePaise = 0;
      let totalOrders = 0;
      let paidOrders = 0;
      let cancelledOrders = 0;

      for (const order of scopedOrders) {
        const isCancelled = order.status === 'cancelled';
        const amount = isCancelled ? 0 : Number(order.total_paise || 0);
        totalOrders += 1;
        if (isCancelled) cancelledOrders += 1;
        if (order.payment_status === 'paid') paidOrders += 1;
        totalRevenuePaise += amount;

        const b = brandMap.get(order.brand_id);
        const bEntry = byBrandMap.get(order.brand_id) || {
          brandId: order.brand_id,
          brandSlug: b?.slug || 'unknown',
          brandName: b?.name || 'Unknown Brand',
          ordersCount: 0,
          revenuePaise: 0,
        };
        bEntry.ordersCount += 1;
        bEntry.revenuePaise += amount;
        byBrandMap.set(order.brand_id, bEntry);

        const o = outletMap.get(order.outlet_id);
        const oEntry = byOutletMap.get(order.outlet_id) || {
          outletId: order.outlet_id,
          outletName: o?.name || 'Outlet',
          brandId: order.brand_id,
          ordersCount: 0,
          revenuePaise: 0,
        };
        oEntry.ordersCount += 1;
        oEntry.revenuePaise += amount;
        byOutletMap.set(order.outlet_id, oEntry);

        const dateKey = String(order.placed_at || '').slice(0, 10) || 'unknown';
        const dEntry = byDateMap.get(dateKey) || {
          date: dateKey,
          ordersCount: 0,
          revenuePaise: 0,
        };
        dEntry.ordersCount += 1;
        dEntry.revenuePaise += amount;
        byDateMap.set(dateKey, dEntry);
      }

      const activeCount = Math.max(1, totalOrders - cancelledOrders);
      return sendOk(res, {
        summary: {
          totalOrders,
          paidOrders,
          cancelledOrders,
          totalRevenuePaise,
          averageOrderValuePaise: totalOrders > cancelledOrders ? Math.round(totalRevenuePaise / activeCount) : 0,
        },
        byBrand: [...byBrandMap.values()],
        byOutlet: [...byOutletMap.values()],
        byDate: [...byDateMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
      });
    })
  );

  // Customers Directory
  router.get(
    '/customers',
    authMw.requirePermission('customers:view', { scope: 'none' }),
    asyncHandler(async (_req, res) => {
      const customers = await repository.listCustomers(150);
      return sendOk(res, customers);
    })
  );

  // Staff Directory & Operations
  router.get(
    '/staff',
    brandCtx.resolveBrand,
    authMw.requirePermission('staff:manage', { scope: 'brand' }),
    asyncHandler(async (req, res) => {
      const staff = await repository.listStaff({
        brandId: req.brand.id,
        outletId: req.query.outletId || null,
      });
      return sendOk(
        res,
        staff.filter((m) => !m.outlet_id || userCanAccessOutlet(req.auth, m.outlet_id, m.brand_id))
      );
    })
  );

  router.post(
    '/staff',
    brandCtx.resolveBrand,
    authMw.requirePermission('staff:manage', { scope: 'brand' }),
    asyncHandler(async (req, res) => {
      const parsed = staffCreateSchema.parse(req.body);
      const outlet = await repository.getOutletByIdOrCode(parsed.outletId);
      if (!outlet || outlet.brand_id !== req.brand.id) {
        throw new AppError(403, 'BRAND_OUTLET_MISMATCH', 'Outlet does not belong to selected brand.');
      }
      if (!userCanAccessOutlet(req.auth, outlet.id, req.brand.id)) {
        throw new AppError(403, 'FORBIDDEN_OUTLET', 'Not authorized to add staff to this outlet.');
      }

      const created = await repository.createStaffMember({
        brandId: req.brand.id,
        outletId: outlet.id,
        fullName: parsed.fullName,
        phone: parsed.phone,
        designation: parsed.designation,
        shiftLabel: parsed.shiftLabel,
        isActive: parsed.isActive,
      });

      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'CREATE_STAFF_MEMBER',
        targetTable: 'staff_members',
        targetId: created.id,
        brandId: req.brand.id,
        outletId: outlet.id,
        newData: created,
      });

      return sendOk(res, created, 201);
    })
  );

  router.patch(
    '/staff/:staffId',
    authMw.requirePermission('staff:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const parsed = staffPatchSchema.parse(req.body);
      const existing = await repository.getStaffById(req.params.staffId);
      if (!existing) throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff record not found.');
      if (!userCanAccessOutlet(req.auth, existing.outlet_id, existing.brand_id)) {
        throw new AppError(403, 'FORBIDDEN_OUTLET', 'Not authorized to manage this staff member.');
      }

      const updated = await repository.updateStaffMember(existing.id, parsed);
      return sendOk(res, updated);
    })
  );

  // Approved RBAC Roles & Permissions Matrix (Super Admin / Staff managers)
  router.get(
    '/rbac/matrix',
    authMw.requirePermission('dashboard:view', { scope: 'none' }),
    asyncHandler(async (_req, res) => {
      const matrix = await repository.listRolePermissionMatrix();
      return sendOk(res, matrix);
    })
  );

  router.get(
    '/rbac/assignments',
    authMw.requirePermission('staff:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const brandIdentifier = req.query.brandSlug || req.query.brandId;
      let brandId = null;
      if (brandIdentifier) {
        const brand = await repository.getBrandBySlugOrId(brandIdentifier);
        if (brand) {
          if (!userCanAccessBrand(req.auth, brand.id)) {
            throw new AppError(403, 'FORBIDDEN_BRAND', 'You do not have access to this brand.');
          }
          brandId = brand.id;
        }
      } else if (!req.auth.isSuperAdmin) {
        throw new AppError(403, 'FORBIDDEN_BRAND', 'Brand filter required for scoped assignment view.');
      }

      const assignments = await repository.listUserAssignments({ brandId });
      return sendOk(res, assignments);
    })
  );

  // Create Outlet under a specific brand
  router.post(
    '/outlets',
    brandCtx.resolveBrand,
    authMw.requirePermission('outlets:manage', { scope: 'brand' }),
    asyncHandler(async (req, res) => {
      const parsed = outletCreateSchema.parse(req.body);
      const created = await repository.createOutlet({
        brandId: req.brand.id,
        code: parsed.code,
        name: parsed.name,
        addressLine: parsed.addressLine,
        zone: parsed.zone,
        city: parsed.city,
        pincode: parsed.pincode,
        deliveryRadiusKm: parsed.deliveryRadiusKm,
        supportsTakeaway: parsed.supportsTakeaway,
        supportsDelivery: parsed.supportsDelivery,
      });
      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'CREATE_OUTLET',
        targetTable: 'outlets',
        targetId: created.id,
        brandId: req.brand.id,
        outletId: created.id,
        newData: created,
      });
      return sendOk(res, created, 201);
    })
  );

  // Outlet Settings Update
  router.patch(
    '/outlets/:outletId/settings',
    brandCtx.resolveOutlet({ required: true }),
    authMw.requirePermission('settings:manage', { scope: 'outlet' }),
    asyncHandler(async (req, res) => {
      const parsed = outletSettingsPatchSchema.parse(req.body);
      const updated = await repository.updateOutletSettings(req.outlet.id, parsed);
      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'UPDATE_OUTLET_SETTINGS',
        targetTable: 'outlets',
        targetId: req.outlet.id,
        brandId: req.outlet.brand_id,
        outletId: req.outlet.id,
        oldData: req.outlet,
        newData: updated,
      });
      return sendOk(res, updated);
    })
  );

  // Brand-isolated Audit Logs
  router.get(
    '/audit-logs',
    authMw.requirePermission('settings:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const brandId = req.query.brandId || null;
      if (brandId && !userCanAccessBrand(req.auth, brandId)) {
        throw new AppError(403, 'FORBIDDEN_BRAND', 'Cannot inspect another brand audit trail.');
      }
      const logs = await repository.listAuditLogs({
        brandId,
        outletId: req.query.outletId || null,
      });
      return sendOk(res, logs);
    })
  );

  return router;
}

module.exports = { createAdminRoutes };
