const express = require('express');
const { AppError, asyncHandler, sendOk } = require('../../utils/apiResponse');
const { userCanAccessBrand } = require('../../middleware/auth');
const {
  categoryCreateSchema,
  categoryUpdateSchema,
  productCreateSchema,
  productUpdateSchema,
  variantPatchSchema,
  addonGroupCreateSchema,
  addonCreateSchema,
  addonPatchSchema,
} = require('../../middleware/validateOrder');

/**
 * Brand-isolated Admin Catalog CRUD routes (Categories, Products, Variants, Images & Add-ons).
 */
function createAdminCatalogRoutes({ repository, authMw, brandCtx }) {
  const router = express.Router();

  // --- Categories ---
  router.get(
    '/categories',
    brandCtx.resolveBrand,
    authMw.requirePermission('menu:manage', { scope: 'brand' }),
    asyncHandler(async (req, res) => {
      const categories = await repository.listCategories(req.brand.id, { includeInactive: true });
      return sendOk(res, categories);
    })
  );

  router.post(
    '/categories',
    brandCtx.resolveBrand,
    authMw.requirePermission('menu:manage', { scope: 'brand' }),
    asyncHandler(async (req, res) => {
      const parsed = categoryCreateSchema.parse(req.body);
      const created = await repository.createCategory({
        brandId: req.brand.id,
        slug: parsed.slug,
        name: parsed.name,
        sortOrder: parsed.sortOrder,
        imageUrl: parsed.imageUrl || null,
        isActive: parsed.isActive,
      });

      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'CREATE_CATEGORY',
        targetTable: 'categories',
        targetId: created.id,
        brandId: req.brand.id,
        newData: created,
      });

      return sendOk(res, created, 201);
    })
  );

  router.patch(
    '/categories/:categoryId',
    authMw.requirePermission('menu:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const parsed = categoryUpdateSchema.parse(req.body);
      const existing = await repository.getCategoryById(req.params.categoryId);
      if (!existing) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found.');
      if (!userCanAccessBrand(req.auth, existing.brand_id)) {
        throw new AppError(403, 'FORBIDDEN_BRAND', 'You do not have access to this brand category.');
      }

      const updated = await repository.updateCategory(existing.id, parsed);
      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'UPDATE_CATEGORY',
        targetTable: 'categories',
        targetId: existing.id,
        brandId: existing.brand_id,
        oldData: existing,
        newData: updated,
      });

      return sendOk(res, updated);
    })
  );

  router.delete(
    '/categories/:categoryId',
    authMw.requirePermission('menu:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const existing = await repository.getCategoryById(req.params.categoryId);
      if (!existing) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found.');
      if (!userCanAccessBrand(req.auth, existing.brand_id)) {
        throw new AppError(403, 'FORBIDDEN_BRAND', 'You do not have access to this brand category.');
      }

      const archived = await repository.archiveCategory(existing.id);
      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'ARCHIVE_CATEGORY',
        targetTable: 'categories',
        targetId: existing.id,
        brandId: existing.brand_id,
        oldData: existing,
      });

      return sendOk(res, archived);
    })
  );

  // --- Products & Variants ---
  router.get(
    '/products',
    brandCtx.resolveBrand,
    authMw.requirePermission('menu:manage', { scope: 'brand' }),
    asyncHandler(async (req, res) => {
      const products = await repository.listAdminProducts(req.brand.id);
      return sendOk(res, products);
    })
  );

  router.post(
    '/products',
    brandCtx.resolveBrand,
    authMw.requirePermission('menu:manage', { scope: 'brand' }),
    asyncHandler(async (req, res) => {
      const parsed = productCreateSchema.parse(req.body);
      const category = await repository.getCategoryById(parsed.categoryId);
      if (!category || category.brand_id !== req.brand.id) {
        throw new AppError(
          403,
          'CROSS_BRAND_CATEGORY_FORBIDDEN',
          'Selected category does not belong to this brand.'
        );
      }

      const created = await repository.createProduct({
        brandId: req.brand.id,
        categoryId: parsed.categoryId,
        sku: parsed.sku,
        name: parsed.name,
        description: parsed.description,
        isVeg: parsed.isVeg,
        imageUrl: parsed.imageUrl || null,
        prepTimeMins: parsed.prepTimeMins,
        isBestseller: parsed.isBestseller,
        isChefSpecial: parsed.isChefSpecial,
        isSpicy: parsed.isSpicy,
        variants: parsed.variants,
        addonGroupIds: parsed.addonGroupIds,
      });

      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'CREATE_PRODUCT',
        targetTable: 'products',
        targetId: created.id,
        brandId: req.brand.id,
        newData: created,
      });

      return sendOk(res, created, 201);
    })
  );

  router.patch(
    '/products/:productId',
    authMw.requirePermission('menu:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const parsed = productUpdateSchema.parse(req.body);
      const existing = await repository.getProductById(req.params.productId);
      if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
      if (!userCanAccessBrand(req.auth, existing.brand_id)) {
        throw new AppError(403, 'FORBIDDEN_BRAND', 'You do not have access to this brand product.');
      }

      if (parsed.categoryId) {
        const category = await repository.getCategoryById(parsed.categoryId);
        if (!category || category.brand_id !== existing.brand_id) {
          throw new AppError(
            403,
            'CROSS_BRAND_CATEGORY_FORBIDDEN',
            'Target category does not belong to this brand.'
          );
        }
      }

      const updated = await repository.updateProduct(existing.id, existing.brand_id, {
        ...parsed,
        imageUrl: parsed.imageUrl === '' ? null : parsed.imageUrl,
      });

      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'UPDATE_PRODUCT',
        targetTable: 'products',
        targetId: existing.id,
        brandId: existing.brand_id,
        oldData: existing,
        newData: updated,
      });

      return sendOk(res, updated);
    })
  );

  router.delete(
    '/products/:productId',
    authMw.requirePermission('menu:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const existing = await repository.getProductById(req.params.productId);
      if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
      if (!userCanAccessBrand(req.auth, existing.brand_id)) {
        throw new AppError(403, 'FORBIDDEN_BRAND', 'You do not have access to this brand product.');
      }

      const archived = await repository.archiveProduct(existing.id);
      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'ARCHIVE_PRODUCT',
        targetTable: 'products',
        targetId: existing.id,
        brandId: existing.brand_id,
        oldData: existing,
      });

      return sendOk(res, archived);
    })
  );

  router.patch(
    '/variants/:variantId',
    authMw.requirePermission('menu:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const parsed = variantPatchSchema.parse(req.body);
      const updated = await repository.updateVariantById(req.params.variantId, parsed);
      if (!updated) throw new AppError(404, 'VARIANT_NOT_FOUND', 'Variant not found.');
      if (!userCanAccessBrand(req.auth, updated.brand_id)) {
        throw new AppError(403, 'FORBIDDEN_BRAND', 'You do not have access to this brand variant.');
      }

      await repository.writeAuditLog({
        actorUserId: req.auth.user.id,
        actorRole: req.auth.roleCodes[0] || null,
        action: 'UPDATE_VARIANT_PRICE',
        targetTable: 'product_variants',
        targetId: updated.id,
        brandId: updated.brand_id,
        newData: updated,
      });

      return sendOk(res, updated);
    })
  );

  // --- Add-on Groups & Add-ons ---
  router.get(
    '/addons',
    brandCtx.resolveBrand,
    authMw.requirePermission('menu:manage', { scope: 'brand' }),
    asyncHandler(async (req, res) => {
      const data = await repository.listAddonGroupsAndAddons(req.brand.id);
      return sendOk(res, data);
    })
  );

  router.post(
    '/addon-groups',
    brandCtx.resolveBrand,
    authMw.requirePermission('menu:manage', { scope: 'brand' }),
    asyncHandler(async (req, res) => {
      const parsed = addonGroupCreateSchema.parse(req.body);
      const created = await repository.createAddonGroup({
        brandId: req.brand.id,
        name: parsed.name,
        minSelect: parsed.minSelect,
        maxSelect: parsed.maxSelect,
        isRequired: parsed.isRequired,
      });
      return sendOk(res, created, 201);
    })
  );

  router.post(
    '/addons',
    brandCtx.resolveBrand,
    authMw.requirePermission('menu:manage', { scope: 'brand' }),
    asyncHandler(async (req, res) => {
      const parsed = addonCreateSchema.parse(req.body);
      const { addonGroups } = await repository.listAddonGroupsAndAddons(req.brand.id);
      if (!addonGroups.some((g) => g.id === parsed.addonGroupId)) {
        throw new AppError(403, 'FORBIDDEN_ADDON_GROUP', 'Addon group does not belong to this brand.');
      }

      const created = await repository.createAddon({
        addonGroupId: parsed.addonGroupId,
        brandId: req.brand.id,
        name: parsed.name,
        pricePaise: parsed.pricePaise,
        isVeg: parsed.isVeg,
        isActive: parsed.isActive,
      });
      return sendOk(res, created, 201);
    })
  );

  router.patch(
    '/addons/:addonId',
    authMw.requirePermission('menu:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const parsed = addonPatchSchema.parse(req.body);
      const updated = await repository.updateAddon(req.params.addonId, parsed);
      if (!updated) throw new AppError(404, 'ADDON_NOT_FOUND', 'Addon not found.');
      if (!userCanAccessBrand(req.auth, updated.brand_id)) {
        throw new AppError(403, 'FORBIDDEN_BRAND', 'You do not have access to this brand addon.');
      }
      return sendOk(res, updated);
    })
  );

  router.delete(
    '/addons/:addonId',
    authMw.requirePermission('menu:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const deleted = await repository.deleteAddon(req.params.addonId);
      if (!deleted) throw new AppError(404, 'ADDON_NOT_FOUND', 'Addon not found.');
      if (!userCanAccessBrand(req.auth, deleted.brand_id)) {
        throw new AppError(403, 'FORBIDDEN_BRAND', 'You do not have access to this brand addon.');
      }
      return sendOk(res, deleted);
    })
  );

  return router;
}

module.exports = { createAdminCatalogRoutes };
