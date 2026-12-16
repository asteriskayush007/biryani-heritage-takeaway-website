const crypto = require('crypto');
const { normalizePhoneE164 } = require('../config/env');
const { getSupabaseAdmin, isSupabaseServerConfigured } = require('../config/supabase');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeActorUuid(actorId) {
  return typeof actorId === 'string' && UUID_REGEX.test(actorId) ? actorId : null;
}

function must(res, context) {
  if (res.error) {
    const err = new Error(`Database error (${context}): ${res.error.message}`);
    err.dbCode = res.error.code;
    throw err;
  }
  return res.data;
}

class SupabaseRepository {
  constructor(client = null) {
    this._client = client;
  }

  get db() {
    return this._client || getSupabaseAdmin();
  }

  // ---------- Auth & RBAC Resolution ----------
  async getOperatorAuthContext(authUserId) {
    const [profileRes, assignmentsRes, customerRes] = await Promise.all([
      this.db.from('user_profiles').select('*').eq('id', authUserId).maybeSingle(),
      this.db
        .from('user_assignments')
        .select('id, brand_id, outlet_id, is_active, roles!inner(id, code, name)')
        .eq('user_id', authUserId)
        .eq('is_active', true),
      this.db.from('customers').select('*').eq('auth_user_id', authUserId).maybeSingle(),
    ]);

    const profile = must(profileRes, 'getUserProfile');
    const assignments = must(assignmentsRes, 'getUserAssignments') || [];
    const customer = must(customerRes, 'getCustomerByAuthId');

    const roleIds = [...new Set(assignments.map((a) => a.roles?.id).filter(Boolean))];
    let permissions = [];
    if (roleIds.length > 0) {
      const rpRes = await this.db
        .from('role_permissions')
        .select('permission_code')
        .in('role_id', roleIds);
      permissions = [...new Set((must(rpRes, 'getRolePermissions') || []).map((r) => r.permission_code))];
    }

    const roleCodes = [...new Set(assignments.map((a) => a.roles?.code).filter(Boolean))];
    const isSuperAdmin = roleCodes.includes('super_admin');
    const hasGlobalBrandScope = assignments.some(
      (a) =>
        a.roles?.code === 'super_admin' ||
        (a.brand_id === null && a.outlet_id === null && a.roles?.code === 'finance_analyst')
    );

    return {
      profile,
      customer,
      assignments,
      roleCodes,
      permissions,
      isSuperAdmin,
      hasGlobalBrandScope,
    };
  }

  async getOrCreateCustomerByPhone({ phone, authUserId = null, fullName = '', email = '' }) {
    const rawPhone = String(phone || '').trim();
    const normalizedPhone = normalizePhoneE164(rawPhone) || rawPhone;
    const altPhoneNoPlus = normalizedPhone.startsWith('+') ? normalizedPhone.slice(1) : '';
    if (authUserId) {
      const byAuth = must(
        await this.db.from('customers').select('*').eq('auth_user_id', authUserId).maybeSingle(),
        'findCustomerByAuth'
      );
      if (byAuth) return byAuth;
    }

    if (normalizedPhone) {
      let byPhone = must(
        await this.db.from('customers').select('*').eq('phone', normalizedPhone).maybeSingle(),
        'findCustomerByPhone'
      );
      if (!byPhone && altPhoneNoPlus) {
        byPhone = must(
          await this.db.from('customers').select('*').eq('phone', altPhoneNoPlus).maybeSingle(),
          'findCustomerByPhoneNoPlus'
        );
      }
      if (byPhone) {
        if (authUserId && !byPhone.auth_user_id) {
          return must(
            await this.db
              .from('customers')
              .update({
                auth_user_id: authUserId,
                ...(fullName ? { full_name: fullName } : {}),
                ...(email ? { email } : {}),
              })
              .eq('id', byPhone.id)
              .select('*')
              .single(),
            'linkCustomerAuth'
          );
        }
        return byPhone;
      }
    }

    return must(
      await this.db
        .from('customers')
        .insert({
          auth_user_id: authUserId,
          phone: normalizedPhone || `guest-${crypto.randomUUID()}`,
          full_name: fullName || '',
          email: email || null,
        })
        .select('*')
        .single(),
      'insertCustomer'
    );
  }

  async findCustomerByPhone(phone) {
    const clean = normalizePhoneE164(phone) || String(phone || '').trim();
    if (!clean) return null;
    const altNoPlus = clean.startsWith('+') ? clean.slice(1) : '';
    let row = must(
      await this.db.from('customers').select('*').eq('phone', clean).maybeSingle(),
      'findCustomerByPhone'
    );
    if (!row && altNoPlus) {
      row = must(
        await this.db.from('customers').select('*').eq('phone', altNoPlus).maybeSingle(),
        'findCustomerByPhoneNoPlus'
      );
    }
    return row;
  }

  async findCustomerByEmail(email) {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean) return null;
    return must(
      await this.db.from('customers').select('*').ilike('email', clean).maybeSingle(),
      'findCustomerByEmail'
    );
  }

  async updateCustomerProfile(customerId, patch) {
    return must(
      await this.db
        .from('customers')
        .update({
          ...(patch.full_name !== undefined ? { full_name: patch.full_name } : {}),
          ...(patch.email !== undefined ? { email: patch.email } : {}),
        })
        .eq('id', customerId)
        .select('*')
        .single(),
      'updateCustomerProfile'
    );
  }

  // ---------- Brands & Outlets ----------
  async listBrands({ includeInactive = false } = {}) {
    let q = this.db.from('brands').select('*').is('deleted_at', null).order('created_at', { ascending: true });
    if (!includeInactive) q = q.eq('is_active', true);
    return must(await q, 'listBrands') || [];
  }

  async getBrandBySlugOrId(identifier) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      String(identifier || '')
    );
    const col = isUuid ? 'id' : 'slug';
    return must(
      await this.db.from('brands').select('*').eq(col, identifier).is('deleted_at', null).maybeSingle(),
      'getBrandBySlugOrId'
    );
  }

  async listOutlets({ brandId = null, includeInactive = false } = {}) {
    let q = this.db.from('outlets').select('*').is('deleted_at', null).order('created_at', { ascending: true });
    if (brandId) q = q.eq('brand_id', brandId);
    if (!includeInactive) q = q.eq('is_active', true);
    return must(await q, 'listOutlets') || [];
  }

  async getOutletByIdOrCode(identifier) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      String(identifier || '')
    );
    const col = isUuid ? 'id' : 'code';
    return must(
      await this.db.from('outlets').select('*').eq(col, identifier).is('deleted_at', null).maybeSingle(),
      'getOutletByIdOrCode'
    );
  }

  async listOutletServiceAreas(outletId) {
    return (
      must(
        await this.db
          .from('outlet_service_areas')
          .select('*')
          .eq('outlet_id', outletId)
          .eq('is_active', true),
        'listOutletServiceAreas'
      ) || []
    );
  }

  async listOutletHours(outletId) {
    return (
      must(
        await this.db
          .from('outlet_operating_hours')
          .select('*')
          .eq('outlet_id', outletId)
          .order('day_of_week', { ascending: true }),
        'listOutletHours'
      ) || []
    );
  }

  // ---------- Catalog & Availability ----------
  async listCategories(brandId, { includeInactive = false } = {}) {
    let q = this.db
      .from('categories')
      .select('*')
      .eq('brand_id', brandId)
      .is('deleted_at', null)
      .order('sort_order', { ascending: true });
    if (!includeInactive) q = q.eq('is_active', true);
    return must(await q, 'listCategories') || [];
  }

  async getBrandMenuHydrated(brandId, outletId = null) {
    const [categoriesRes, productsRes, variantsRes, addonGroupsRes, addonsRes, linksRes, imagesRes] =
      await Promise.all([
        this.db
          .from('categories')
          .select('*')
          .eq('brand_id', brandId)
          .eq('is_active', true)
          .is('deleted_at', null)
          .order('sort_order', { ascending: true }),
        this.db
          .from('products')
          .select('*')
          .eq('brand_id', brandId)
          .eq('is_archived', false)
          .is('deleted_at', null),
        this.db
          .from('product_variants')
          .select('*')
          .eq('brand_id', brandId)
          .eq('is_active', true),
        this.db.from('addon_groups').select('*').eq('brand_id', brandId),
        this.db.from('addons').select('*').eq('brand_id', brandId).eq('is_active', true),
        this.db.from('product_addon_groups').select('*').eq('brand_id', brandId),
        this.db.from('product_images').select('*').eq('brand_id', brandId).order('sort_order', { ascending: true }),
      ]);

    let availability = [];
    if (outletId) {
      availability =
        must(
          await this.db
            .from('outlet_product_availability')
            .select('*')
            .eq('outlet_id', outletId),
          'getOutletAvailability'
        ) || [];
    }

    return {
      categories: must(categoriesRes, 'menuCategories') || [],
      products: must(productsRes, 'menuProducts') || [],
      variants: must(variantsRes, 'menuVariants') || [],
      addonGroups: must(addonGroupsRes, 'menuAddonGroups') || [],
      addons: must(addonsRes, 'menuAddons') || [],
      productAddonLinks: must(linksRes, 'menuProductAddonLinks') || [],
      images: must(imagesRes, 'menuImages') || [],
      availability,
    };
  }

  async setOutletProductAvailability({ outletId, brandId, productId, isAvailable, manualStatus, reason, actorUserId }) {
    const safeActorId = normalizeActorUuid(actorUserId);
    const existing = await this.db
      .from('outlet_product_availability')
      .select('is_available')
      .eq('outlet_id', outletId)
      .eq('product_id', productId)
      .maybeSingle();

    const saved = must(
      await this.db
        .from('outlet_product_availability')
        .upsert(
          {
            outlet_id: outletId,
            brand_id: brandId,
            product_id: productId,
            is_available: isAvailable,
            manual_status: manualStatus,
            reason: reason || '',
            updated_by: safeActorId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'outlet_id,product_id' }
        )
        .select('*')
        .single(),
      'setOutletAvailability'
    );

    await this.db
      .from('sold_out_records')
      .insert({
        outlet_id: outletId,
        brand_id: brandId,
        product_id: productId,
        previous_available: existing?.data ? existing.data.is_available : null,
        new_available: isAvailable,
        manual_status: manualStatus,
        reason: reason || '',
        changed_by: safeActorId,
      })
      .then(() => {})
      .catch(() => {});

    return saved;
  }

  async listSoldOutHistory(outletId, limit = 50) {
    return (
      must(
        await this.db
          .from('sold_out_records')
          .select('*')
          .eq('outlet_id', outletId)
          .order('changed_at', { ascending: false })
          .limit(limit),
        'listSoldOutHistory'
      ) || []
    );
  }

  // ---------- Admin Catalog CRUD ----------
  async getCategoryById(categoryId) {
    return must(
      await this.db
        .from('categories')
        .select('*')
        .eq('id', categoryId)
        .is('deleted_at', null)
        .maybeSingle(),
      'getCategoryById'
    );
  }

  async createCategory({ brandId, slug, name, sortOrder = 0, imageUrl = null, isActive = true }) {
    return must(
      await this.db
        .from('categories')
        .insert({
          brand_id: brandId,
          slug,
          name,
          sort_order: sortOrder,
          image_url: imageUrl,
          is_active: isActive,
        })
        .select('*')
        .single(),
      'createCategory'
    );
  }

  async updateCategory(categoryId, patch) {
    const allowed = {};
    if (patch.name !== undefined) allowed.name = patch.name;
    if (patch.slug !== undefined) allowed.slug = patch.slug;
    if (patch.sortOrder !== undefined) allowed.sort_order = patch.sortOrder;
    if (patch.imageUrl !== undefined) allowed.image_url = patch.imageUrl;
    if (patch.isActive !== undefined) allowed.is_active = patch.isActive;
    return must(
      await this.db.from('categories').update(allowed).eq('id', categoryId).select('*').single(),
      'updateCategory'
    );
  }

  async archiveCategory(categoryId) {
    return must(
      await this.db
        .from('categories')
        .update({ is_active: false, deleted_at: new Date().toISOString() })
        .eq('id', categoryId)
        .select('*')
        .single(),
      'archiveCategory'
    );
  }

  async getProductById(productId) {
    return must(
      await this.db
        .from('products')
        .select('*')
        .eq('id', productId)
        .is('deleted_at', null)
        .maybeSingle(),
      'getProductById'
    );
  }

  async listAdminProducts(brandId) {
    const [productsRes, variantsRes, imagesRes, linksRes] = await Promise.all([
      this.db
        .from('products')
        .select('*')
        .eq('brand_id', brandId)
        .is('deleted_at', null)
        .order('created_at', { ascending: false }),
      this.db.from('product_variants').select('*').eq('brand_id', brandId),
      this.db.from('product_images').select('*').eq('brand_id', brandId).order('sort_order', { ascending: true }),
      this.db.from('product_addon_groups').select('*').eq('brand_id', brandId),
    ]);
    const products = must(productsRes, 'listAdminProducts') || [];
    const variants = must(variantsRes, 'listAdminProductVariants') || [];
    const images = must(imagesRes, 'listAdminProductImages') || [];
    const links = must(linksRes, 'listAdminAddonLinks') || [];

    return products.map((p) => ({
      ...p,
      variants: variants.filter((v) => v.product_id === p.id),
      images: images.filter((img) => img.product_id === p.id),
      addon_group_ids: links.filter((l) => l.product_id === p.id).map((l) => l.addon_group_id),
    }));
  }

  async createProduct({
    brandId,
    categoryId,
    sku,
    name,
    description = '',
    isVeg = true,
    imageUrl = null,
    prepTimeMins = 20,
    isBestseller = false,
    isChefSpecial = false,
    isSpicy = false,
    variants = [],
    addonGroupIds = [],
  }) {
    const product = must(
      await this.db
        .from('products')
        .insert({
          brand_id: brandId,
          category_id: categoryId,
          sku,
          name,
          description,
          is_veg: isVeg,
          image_url: imageUrl,
          prep_time_mins: prepTimeMins,
          is_bestseller: isBestseller,
          is_chef_special: isChefSpecial,
          is_spicy: isSpicy,
          is_archived: false,
        })
        .select('*')
        .single(),
      'createProduct'
    );

    const insertedVariants = [];
    for (let idx = 0; idx < variants.length; idx += 1) {
      const v = variants[idx];
      const savedV = must(
        await this.db
          .from('product_variants')
          .insert({
            product_id: product.id,
            brand_id: brandId,
            portion_key: v.portionKey,
            label: v.label,
            price_paise: v.pricePaise,
            original_price_paise: v.originalPricePaise ?? null,
            is_default: v.isDefault ?? idx === 0,
            is_active: true,
          })
          .select('*')
          .single(),
        'insertProductVariant'
      );
      insertedVariants.push(savedV);
    }

    if (imageUrl) {
      await this.db.from('product_images').insert({
        product_id: product.id,
        brand_id: brandId,
        storage_bucket: 'product-images',
        storage_path: imageUrl,
        public_url: imageUrl,
        alt_text: name,
        is_primary: true,
        sort_order: 0,
      });
    }

    if (addonGroupIds.length > 0) {
      await this.db.from('product_addon_groups').insert(
        addonGroupIds.map((gid, i) => ({
          product_id: product.id,
          addon_group_id: gid,
          brand_id: brandId,
          sort_order: i,
        }))
      );
    }

    return { ...product, variants: insertedVariants, addon_group_ids: addonGroupIds };
  }

  async updateProduct(productId, brandId, patch) {
    const allowed = {};
    if (patch.categoryId !== undefined) allowed.category_id = patch.categoryId;
    if (patch.sku !== undefined) allowed.sku = patch.sku;
    if (patch.name !== undefined) allowed.name = patch.name;
    if (patch.description !== undefined) allowed.description = patch.description;
    if (patch.isVeg !== undefined) allowed.is_veg = patch.isVeg;
    if (patch.imageUrl !== undefined) allowed.image_url = patch.imageUrl;
    if (patch.prepTimeMins !== undefined) allowed.prep_time_mins = patch.prepTimeMins;
    if (patch.isBestseller !== undefined) allowed.is_bestseller = patch.isBestseller;
    if (patch.isChefSpecial !== undefined) allowed.is_chef_special = patch.isChefSpecial;
    if (patch.isSpicy !== undefined) allowed.is_spicy = patch.isSpicy;
    if (patch.isArchived !== undefined) allowed.is_archived = patch.isArchived;

    const updated =
      Object.keys(allowed).length > 0
        ? must(
            await this.db.from('products').update(allowed).eq('id', productId).select('*').single(),
            'updateProduct'
          )
        : await this.getProductById(productId);

    if (Array.isArray(patch.variants)) {
      for (const v of patch.variants) {
        await this.db.from('product_variants').upsert(
          {
            product_id: productId,
            brand_id: brandId,
            portion_key: v.portionKey,
            label: v.label,
            price_paise: v.pricePaise,
            original_price_paise: v.originalPricePaise ?? null,
            is_default: Boolean(v.isDefault),
            is_active: v.isActive !== false,
          },
          { onConflict: 'product_id,portion_key' }
        );
      }
    }

    if (Array.isArray(patch.addonGroupIds)) {
      await this.db.from('product_addon_groups').delete().eq('product_id', productId);
      if (patch.addonGroupIds.length > 0) {
        await this.db.from('product_addon_groups').insert(
          patch.addonGroupIds.map((gid, i) => ({
            product_id: productId,
            addon_group_id: gid,
            brand_id: brandId,
            sort_order: i,
          }))
        );
      }
    }

    if (patch.imageUrl) {
      await this.db.from('product_images').delete().eq('product_id', productId).eq('is_primary', true);
      await this.db.from('product_images').insert({
        product_id: productId,
        brand_id: brandId,
        storage_bucket: 'product-images',
        storage_path: patch.imageUrl,
        public_url: patch.imageUrl,
        alt_text: updated?.name || 'Product image',
        is_primary: true,
        sort_order: 0,
      });
    }

    const allProducts = await this.listAdminProducts(brandId);
    return allProducts.find((p) => p.id === productId) || updated;
  }

  async archiveProduct(productId) {
    return must(
      await this.db
        .from('products')
        .update({ is_archived: true, deleted_at: new Date().toISOString() })
        .eq('id', productId)
        .select('*')
        .single(),
      'archiveProduct'
    );
  }

  async updateVariantById(variantId, patch) {
    const allowed = {};
    if (patch.label !== undefined) allowed.label = patch.label;
    if (patch.pricePaise !== undefined) allowed.price_paise = patch.pricePaise;
    if (patch.originalPricePaise !== undefined) allowed.original_price_paise = patch.originalPricePaise;
    if (patch.isDefault !== undefined) allowed.is_default = patch.isDefault;
    if (patch.isActive !== undefined) allowed.is_active = patch.isActive;
    return must(
      await this.db.from('product_variants').update(allowed).eq('id', variantId).select('*').single(),
      'updateVariantById'
    );
  }

  async listAddonGroupsAndAddons(brandId) {
    const [groupsRes, addonsRes] = await Promise.all([
      this.db.from('addon_groups').select('*').eq('brand_id', brandId).order('created_at', { ascending: true }),
      this.db.from('addons').select('*').eq('brand_id', brandId).order('created_at', { ascending: true }),
    ]);
    return {
      addonGroups: must(groupsRes, 'listAddonGroups') || [],
      addons: must(addonsRes, 'listAddons') || [],
    };
  }

  async createAddonGroup({ brandId, name, minSelect = 0, maxSelect = 3, isRequired = false }) {
    return must(
      await this.db
        .from('addon_groups')
        .insert({
          brand_id: brandId,
          name,
          min_select: minSelect,
          max_select: maxSelect,
          is_required: isRequired,
        })
        .select('*')
        .single(),
      'createAddonGroup'
    );
  }

  async createAddon({ addonGroupId, brandId, name, pricePaise, isVeg = true, isActive = true }) {
    return must(
      await this.db
        .from('addons')
        .insert({
          addon_group_id: addonGroupId,
          brand_id: brandId,
          name,
          price_paise: pricePaise,
          is_veg: isVeg,
          is_active: isActive,
        })
        .select('*')
        .single(),
      'createAddon'
    );
  }

  async updateAddon(addonId, patch) {
    const allowed = {};
    if (patch.name !== undefined) allowed.name = patch.name;
    if (patch.pricePaise !== undefined) allowed.price_paise = patch.pricePaise;
    if (patch.isVeg !== undefined) allowed.is_veg = patch.isVeg;
    if (patch.isActive !== undefined) allowed.is_active = patch.isActive;
    return must(
      await this.db.from('addons').update(allowed).eq('id', addonId).select('*').single(),
      'updateAddon'
    );
  }

  async deleteAddon(addonId) {
    return must(
      await this.db.from('addons').delete().eq('id', addonId).select('*').maybeSingle(),
      'deleteAddon'
    );
  }

  // ---------- Outlet Inventory & Reorders ----------
  async listOutletInventoryItems(outletId) {
    return (
      must(
        await this.db
          .from('outlet_inventory_items')
          .select('*')
          .eq('outlet_id', outletId)
          .order('name', { ascending: true }),
        'listOutletInventoryItems'
      ) || []
    );
  }

  async getInventoryItemById(itemId) {
    return must(
      await this.db.from('outlet_inventory_items').select('*').eq('id', itemId).maybeSingle(),
      'getInventoryItemById'
    );
  }

  async createOutletInventoryItem({ brandId, outletId, sku, name, unit = 'kg', currentQty = 0, reorderThreshold = 5 }) {
    return must(
      await this.db
        .from('outlet_inventory_items')
        .insert({
          brand_id: brandId,
          outlet_id: outletId,
          sku,
          name,
          unit,
          current_qty: currentQty,
          reorder_threshold: reorderThreshold,
          last_restocked_at: new Date().toISOString(),
        })
        .select('*')
        .single(),
      'createOutletInventoryItem'
    );
  }

  async updateOutletInventoryItem(itemId, patch) {
    const allowed = {};
    if (patch.name !== undefined) allowed.name = patch.name;
    if (patch.unit !== undefined) allowed.unit = patch.unit;
    if (patch.currentQty !== undefined) allowed.current_qty = patch.currentQty;
    if (patch.reorderThreshold !== undefined) allowed.reorder_threshold = patch.reorderThreshold;
    if (patch.restocked) allowed.last_restocked_at = new Date().toISOString();
    return must(
      await this.db.from('outlet_inventory_items').update(allowed).eq('id', itemId).select('*').single(),
      'updateOutletInventoryItem'
    );
  }

  async listOutletReorders(outletId) {
    return (
      must(
        await this.db
          .from('reorder_requests')
          .select('*')
          .eq('outlet_id', outletId)
          .order('created_at', { ascending: false }),
        'listOutletReorders'
      ) || []
    );
  }

  async createOutletReorder({ brandId, outletId, inventoryItemId, requestedQty, notes = '', requestedBy = null }) {
    return must(
      await this.db
        .from('reorder_requests')
        .insert({
          brand_id: brandId,
          outlet_id: outletId,
          inventory_item_id: inventoryItemId,
          requested_qty: requestedQty,
          status: 'requested',
          notes,
          requested_by: normalizeActorUuid(requestedBy),
        })
        .select('*')
        .single(),
      'createOutletReorder'
    );
  }

  // ---------- Offers ----------
  async listOffers({ status = null } = {}) {
    let q = this.db.from('global_offers').select('*').order('created_at', { ascending: false });
    if (status) q = q.eq('status', status);
    const offers = must(await q, 'listOffers') || [];
    if (offers.length === 0) return [];
    const offerIds = offers.map((o) => o.id);
    const [bRes, oRes, pRes] = await Promise.all([
      this.db.from('offer_brand_targets').select('*').in('offer_id', offerIds),
      this.db.from('offer_outlet_targets').select('*').in('offer_id', offerIds),
      this.db.from('offer_product_targets').select('*').in('offer_id', offerIds),
    ]);
    const brandTargets = must(bRes, 'offerBrandTargets') || [];
    const outletTargets = must(oRes, 'offerOutletTargets') || [];
    const productTargets = must(pRes, 'offerProductTargets') || [];

    return offers.map((offer) => ({
      ...offer,
      brand_targets: brandTargets.filter((t) => t.offer_id === offer.id),
      outlet_targets: outletTargets.filter((t) => t.offer_id === offer.id),
      product_targets: productTargets.filter((t) => t.offer_id === offer.id),
    }));
  }

  async getOfferByCodeOrId(identifier) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      String(identifier || '')
    );
    const col = isUuid ? 'id' : 'internal_code';
    const val = isUuid ? identifier : String(identifier || '').trim().toUpperCase();
    const offer = must(
      await this.db.from('global_offers').select('*').eq(col, val).maybeSingle(),
      'getOfferByCodeOrId'
    );
    if (!offer) return null;
    const [bRes, oRes, pRes] = await Promise.all([
      this.db.from('offer_brand_targets').select('*').eq('offer_id', offer.id),
      this.db.from('offer_outlet_targets').select('*').eq('offer_id', offer.id),
      this.db.from('offer_product_targets').select('*').eq('offer_id', offer.id),
    ]);
    return {
      ...offer,
      brand_targets: must(bRes, 'offerBrandTargets') || [],
      outlet_targets: must(oRes, 'offerOutletTargets') || [],
      product_targets: must(pRes, 'offerProductTargets') || [],
    };
  }

  async createOffer(input, actorUserId = null) {
    const offer = must(
      await this.db
        .from('global_offers')
        .insert({
          internal_code: input.internalCode.toUpperCase(),
          name: input.name,
          description: input.description || '',
          offer_type: input.offerType,
          status: input.status || 'draft',
          brand_scope_mode: input.brandScopeMode,
          outlet_scope_mode: input.outletScopeMode,
          product_scope_mode: input.productScopeMode,
          discount_kind: input.discountKind,
          percentage_value: input.percentageValue ?? null,
          flat_amount_paise: input.flatAmountPaise ?? null,
          product_discount_paise: input.productDiscountPaise ?? null,
          bogo_buy_qty: input.bogoBuyQty ?? null,
          bogo_get_qty: input.bogoGetQty ?? null,
          min_order_paise: input.minOrderPaise ?? 0,
          max_discount_cap_paise: input.maxDiscountCapPaise ?? null,
          max_total_redemptions: input.maxTotalRedemptions ?? null,
          max_redemptions_per_user: input.maxRedemptionsPerUser ?? null,
          allow_stacking: Boolean(input.allowStacking),
          stacking_group: input.stackingGroup ?? null,
          start_date: input.startDate,
          end_date: input.endDate,
          start_time: input.startTime || null,
          end_time: input.endTime || null,
          days_of_week: input.daysOfWeek || [0, 1, 2, 3, 4, 5, 6],
          created_by: normalizeActorUuid(actorUserId),
          updated_by: normalizeActorUuid(actorUserId),
        })
        .select('*')
        .single(),
      'createOffer'
    );

    if (Array.isArray(input.brandIds) && input.brandIds.length > 0) {
      await this.db.from('offer_brand_targets').insert(
        input.brandIds.map((brandId) => ({ offer_id: offer.id, brand_id: brandId }))
      );
    }
    if (Array.isArray(input.outletTargets) && input.outletTargets.length > 0) {
      await this.db.from('offer_outlet_targets').insert(
        input.outletTargets.map((t) => ({
          offer_id: offer.id,
          outlet_id: t.outletId,
          brand_id: t.brandId,
          target_mode: t.targetMode || 'include',
        }))
      );
    }
    if (Array.isArray(input.productTargets) && input.productTargets.length > 0) {
      await this.db.from('offer_product_targets').insert(
        input.productTargets.map((t) => ({
          offer_id: offer.id,
          brand_id: t.brandId,
          category_id: t.categoryId || null,
          product_id: t.productId || null,
          target_mode: t.targetMode || 'include',
        }))
      );
    }

    return this.getOfferByCodeOrId(offer.id);
  }

  async updateOffer(offerId, input, actorUserId = null) {
    const patch = { updated_by: normalizeActorUuid(actorUserId) };
    if (input.internalCode !== undefined) patch.internal_code = input.internalCode.toUpperCase();
    if (input.name !== undefined) patch.name = input.name;
    if (input.description !== undefined) patch.description = input.description;
    if (input.offerType !== undefined) patch.offer_type = input.offerType;
    if (input.status !== undefined) patch.status = input.status;
    if (input.brandScopeMode !== undefined) patch.brand_scope_mode = input.brandScopeMode;
    if (input.outletScopeMode !== undefined) patch.outlet_scope_mode = input.outletScopeMode;
    if (input.productScopeMode !== undefined) patch.product_scope_mode = input.productScopeMode;
    if (input.discountKind !== undefined) patch.discount_kind = input.discountKind;
    if (input.percentageValue !== undefined) patch.percentage_value = input.percentageValue;
    if (input.flatAmountPaise !== undefined) patch.flat_amount_paise = input.flatAmountPaise;
    if (input.productDiscountPaise !== undefined) patch.product_discount_paise = input.productDiscountPaise;
    if (input.bogoBuyQty !== undefined) patch.bogo_buy_qty = input.bogoBuyQty;
    if (input.bogoGetQty !== undefined) patch.bogo_get_qty = input.bogoGetQty;
    if (input.minOrderPaise !== undefined) patch.min_order_paise = input.minOrderPaise;
    if (input.maxDiscountCapPaise !== undefined) patch.max_discount_cap_paise = input.maxDiscountCapPaise;
    if (input.maxTotalRedemptions !== undefined) patch.max_total_redemptions = input.maxTotalRedemptions;
    if (input.maxRedemptionsPerUser !== undefined) patch.max_redemptions_per_user = input.maxRedemptionsPerUser;
    if (input.allowStacking !== undefined) patch.allow_stacking = input.allowStacking;
    if (input.startDate !== undefined) patch.start_date = input.startDate;
    if (input.endDate !== undefined) patch.end_date = input.endDate;
    if (input.startTime !== undefined) patch.start_time = input.startTime;
    if (input.endTime !== undefined) patch.end_time = input.endTime;
    if (input.daysOfWeek !== undefined) patch.days_of_week = input.daysOfWeek;

    must(
      await this.db.from('global_offers').update(patch).eq('id', offerId).select('*').single(),
      'updateOffer'
    );

    if (Array.isArray(input.brandIds)) {
      await this.db.from('offer_brand_targets').delete().eq('offer_id', offerId);
      if (input.brandIds.length > 0) {
        await this.db.from('offer_brand_targets').insert(
          input.brandIds.map((brandId) => ({ offer_id: offerId, brand_id: brandId }))
        );
      }
    }
    if (Array.isArray(input.outletTargets)) {
      await this.db.from('offer_outlet_targets').delete().eq('offer_id', offerId);
      if (input.outletTargets.length > 0) {
        await this.db.from('offer_outlet_targets').insert(
          input.outletTargets.map((t) => ({
            offer_id: offerId,
            outlet_id: t.outletId,
            brand_id: t.brandId,
            target_mode: t.targetMode || 'include',
          }))
        );
      }
    }
    if (Array.isArray(input.productTargets)) {
      await this.db.from('offer_product_targets').delete().eq('offer_id', offerId);
      if (input.productTargets.length > 0) {
        await this.db.from('offer_product_targets').insert(
          input.productTargets.map((t) => ({
            offer_id: offerId,
            brand_id: t.brandId,
            category_id: t.categoryId || null,
            product_id: t.productId || null,
            target_mode: t.targetMode || 'include',
          }))
        );
      }
    }

    return this.getOfferByCodeOrId(offerId);
  }

  async updateOfferStatus(offerId, status, actorUserId = null) {
    must(
      await this.db
        .from('global_offers')
        .update({ status, updated_by: normalizeActorUuid(actorUserId) })
        .eq('id', offerId)
        .select('*')
        .single(),
      'updateOfferStatus'
    );
    return this.getOfferByCodeOrId(offerId);
  }

  async listOfferRedemptions(offerId = null, limit = 100) {
    let q = this.db
      .from('offer_redemptions')
      .select('*')
      .order('redeemed_at', { ascending: false })
      .limit(limit);
    if (offerId) q = q.eq('offer_id', offerId);
    return must(await q, 'listOfferRedemptions') || [];
  }

  async countOfferRedemptions(offerId, customerId = null) {
    const totalRes = await this.db
      .from('offer_redemptions')
      .select('id', { count: 'exact', head: true })
      .eq('offer_id', offerId);
    if (totalRes.error) throw new Error(totalRes.error.message);

    let customerCount = 0;
    if (customerId) {
      const custRes = await this.db
        .from('offer_redemptions')
        .select('id', { count: 'exact', head: true })
        .eq('offer_id', offerId)
        .eq('customer_id', customerId);
      if (custRes.error) throw new Error(custRes.error.message);
      customerCount = custRes.count || 0;
    }

    return { totalCount: totalRes.count || 0, customerCount };
  }

  async countCustomerCompletedOrders(customerId) {
    const res = await this.db
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('customer_id', customerId)
      .neq('status', 'cancelled');
    if (res.error) throw new Error(res.error.message);
    return res.count || 0;
  }

  // ---------- Customers: Addresses, Favorites & Loyalty ----------
  async listCustomerAddresses(customerId) {
    return (
      must(
        await this.db
          .from('customer_addresses')
          .select('*')
          .eq('customer_id', customerId)
          .is('deleted_at', null)
          .order('is_default', { ascending: false }),
        'listAddresses'
      ) || []
    );
  }

  async createCustomerAddress(customerId, payload) {
    if (payload.is_default) {
      await this.db
        .from('customer_addresses')
        .update({ is_default: false })
        .eq('customer_id', customerId);
    }
    return must(
      await this.db
        .from('customer_addresses')
        .insert({ ...payload, customer_id: customerId })
        .select('*')
        .single(),
      'createAddress'
    );
  }

  async deleteCustomerAddress(customerId, addressId) {
    await this.db
      .from('customer_addresses')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', addressId)
      .eq('customer_id', customerId);
  }

  async getLoyaltySummary(customerId) {
    const rows =
      must(
        await this.db
          .from('loyalty_ledger')
          .select('entry_type')
          .eq('customer_id', customerId),
        'getLoyaltySummary'
      ) || [];
    const earned = rows.filter((r) => r.entry_type === 'earn_order').length;
    const reversed = rows.filter((r) => r.entry_type === 'reversal_cancelled').length;
    const claimed = rows.filter((r) => r.entry_type === 'redeem_ninth_free').length;
    const netPaidOrders = Math.max(0, earned - reversed);
    const completedInCycle = netPaidOrders - claimed * 8;
    return {
      totalPaidOrders: netPaidOrders,
      freeOrdersClaimed: claimed,
      completedInCycle: Math.max(0, Math.min(8, completedInCycle)),
      isNinthOrderFree: completedInCycle >= 8,
    };
  }

  // ---------- Orders, Sequences, Items & Status ----------
  async findOrderByIdempotencyKey(idempotencyKey) {
    return must(
      await this.db
        .from('orders')
        .select('*, order_items(*)')
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle(),
      'findOrderByIdempotencyKey'
    );
  }

  async generateBrandOrderNumber(brand) {
    const prefix =
      brand.order_prefix ||
      (brand.slug === 'tbh' ? 'TBH' : brand.slug === 'bawaal' ? 'BWL' : 'CRV');

    try {
      const rpcRes = await this.db.rpc('nextval_order_seq', { p_brand_id: brand.id });
      if (rpcRes && !rpcRes.error && typeof rpcRes.data === 'number') {
        return `${prefix}-${String(rpcRes.data).padStart(4, '0')}`;
      }
    } catch {
      // Fall back to atomic optimistic update on brands.order_seq when RPC is absent.
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const freshBrand = must(
        await this.db
          .from('brands')
          .select('order_seq')
          .eq('id', brand.id)
          .single(),
        'readBrandOrderSeq'
      );
      const currentSeq = Number(freshBrand?.order_seq || 0);
      const nextSeq = currentSeq + 1;

      const { data: updated, error: updateError } = await this.db
        .from('brands')
        .update({ order_seq: nextSeq })
        .eq('id', brand.id)
        .eq('order_seq', currentSeq)
        .select('order_seq')
        .maybeSingle();

      if (updateError) {
        const err = new Error(`Database error (incrementBrandOrderSeq): ${updateError.message}`);
        err.dbCode = updateError.code;
        throw err;
      }

      if (updated && typeof updated.order_seq === 'number') {
        return `${prefix}-${String(updated.order_seq).padStart(4, '0')}`;
      }
    }

    return `${prefix}-${Date.now().toString().slice(-6)}${crypto.randomInt(10, 99)}`;
  }

  async createOrderWithSnapshots({
    orderPayload,
    itemsPayload,
    initialStatusNote = 'Order initialized on server',
    offerRedemptionPayload = null,
    loyaltyEntryType = null,
  }) {
    const order = must(
      await this.db.from('orders').insert(orderPayload).select('*').single(),
      'insertOrder'
    );

    const insertedItems = [];
    for (const line of itemsPayload) {
      const { addons = [], ...itemRow } = line;
      const savedItem = must(
        await this.db
          .from('order_items')
          .insert({ ...itemRow, order_id: order.id })
          .select('*')
          .single(),
        'insertOrderItem'
      );

      const savedAddons = [];
      for (const addon of addons) {
        const savedAddon = must(
          await this.db
            .from('order_item_addons')
            .insert({ ...addon, order_item_id: savedItem.id })
            .select('*')
            .single(),
          'insertOrderItemAddon'
        );
        savedAddons.push(savedAddon);
      }
      insertedItems.push({ ...savedItem, addons: savedAddons });
    }

    await this.db.from('order_status_history').insert({
      order_id: order.id,
      brand_id: order.brand_id,
      outlet_id: order.outlet_id,
      from_status: null,
      to_status: order.status,
      actor_type: 'system',
      note: initialStatusNote,
    });

    if (offerRedemptionPayload) {
      await this.db.from('offer_redemptions').insert({
        ...offerRedemptionPayload,
        order_id: order.id,
        brand_id: order.brand_id,
        outlet_id: order.outlet_id,
      });
    }

    if (loyaltyEntryType) {
      await this.db.from('loyalty_ledger').insert({
        customer_id: order.customer_id,
        order_id: order.id,
        brand_id: order.brand_id,
        entry_type: loyaltyEntryType,
      });
    }

    return { ...order, order_items: insertedItems };
  }

  async _attachOrderStatusHistories(orders) {
    if (!Array.isArray(orders) || orders.length === 0) return [];
    const orderIds = orders.map((o) => o.id);
    const historyRes = await this.db
      .from('order_status_history')
      .select('*')
      .in('order_id', orderIds)
      .order('created_at', { ascending: true });
    const historyRows = historyRes.error ? [] : historyRes.data || [];
    const historyByOrder = new Map();
    for (const h of historyRows) {
      if (!historyByOrder.has(h.order_id)) historyByOrder.set(h.order_id, []);
      historyByOrder.get(h.order_id).push(h);
    }
    return orders.map((o) => ({
      ...o,
      order_status_history: historyByOrder.get(o.id) || [],
    }));
  }

  async getOrderById(orderId) {
    const order = must(
      await this.db
        .from('orders')
        .select('*, order_items(*)')
        .eq('id', orderId)
        .maybeSingle(),
      'getOrderById'
    );
    if (!order) return null;
    const [enriched] = await this._attachOrderStatusHistories([order]);
    return enriched;
  }

  async getOrderByNumber(orderNumber) {
    const order = must(
      await this.db
        .from('orders')
        .select('*, order_items(*)')
        .eq('order_number', orderNumber)
        .maybeSingle(),
      'getOrderByNumber'
    );
    if (!order) return null;
    const [enriched] = await this._attachOrderStatusHistories([order]);
    return enriched;
  }

  async getOrdersByTokenPairs(tokenPairs) {
    const orders = [];
    for (const pair of tokenPairs) {
      if (!pair?.id || !pair?.token) continue;
      const row = must(
        await this.db
          .from('orders')
          .select('*, order_items(*)')
          .eq('order_number', String(pair.id))
          .eq('order_token', String(pair.token))
          .maybeSingle(),
        'getOrderByTokenPair'
      );
      if (row) orders.push(row);
    }
    return orders.sort((a, b) => new Date(b.placed_at) - new Date(a.placed_at));
  }

  async listOrders({ brandId = null, outletId = null, customerId = null, status = null, limit = 50 } = {}) {
    let q = this.db
      .from('orders')
      .select('*, order_items(*)')
      .order('placed_at', { ascending: false })
      .limit(limit);
    if (brandId) q = q.eq('brand_id', brandId);
    if (outletId) q = q.eq('outlet_id', outletId);
    if (customerId) q = q.eq('customer_id', customerId);
    if (status) q = q.eq('status', status);
    const orders = must(await q, 'listOrders') || [];
    if (orders.length === 0) return [];

    const orderIds = orders.map((o) => o.id);
    const [enrichedOrders, jobsRes] = await Promise.all([
      this._attachOrderStatusHistories(orders),
      this.db
        .from('printer_jobs')
        .select('id, order_id, status, attempts, last_error, printed_at, created_at')
        .in('order_id', orderIds)
        .order('created_at', { ascending: false }),
    ]);
    const jobs = jobsRes.error ? [] : jobsRes.data || [];
    const jobByOrder = new Map();
    for (const j of jobs) {
      if (!jobByOrder.has(j.order_id)) jobByOrder.set(j.order_id, j);
    }

    return enrichedOrders.map((o) => ({
      ...o,
      printer_job: jobByOrder.get(o.id) || null,
    }));
  }

  async updateOrderState({ orderId, nextStatus, nextPaymentStatus = null, actorUserId = null, actorType = 'admin', note = '' }) {
    const existing = await this.getOrderById(orderId);
    if (!existing) return null;

    const patch = {};
    if (nextStatus) patch.status = nextStatus;
    if (nextPaymentStatus) patch.payment_status = nextPaymentStatus;

    const updated = must(
      await this.db.from('orders').update(patch).eq('id', orderId).select('*').single(),
      'updateOrderState'
    );

    if (nextStatus && nextStatus !== existing.status) {
      await this.db.from('order_status_history').insert({
        order_id: existing.id,
        brand_id: existing.brand_id,
        outlet_id: existing.outlet_id,
        from_status: existing.status,
        to_status: nextStatus,
        actor_user_id: normalizeActorUuid(actorUserId),
        actor_type: actorType,
        note: note || '',
      });
    }

    return updated;
  }

  // ---------- Payments & Webhooks ----------
  async getBrandPaymentConfig(brandId, provider = 'razorpay') {
    return must(
      await this.db
        .from('payment_configurations')
        .select('*')
        .eq('brand_id', brandId)
        .eq('provider', provider)
        .eq('is_active', true)
        .maybeSingle(),
      'getBrandPaymentConfig'
    );
  }

  async findPaymentByProviderPaymentId(providerPaymentId) {
    return must(
      await this.db
        .from('payment_transactions')
        .select('*')
        .eq('provider_payment_id', providerPaymentId)
        .maybeSingle(),
      'findPaymentByProviderPaymentId'
    );
  }

  async findPaymentByProviderOrderId(providerOrderId) {
    return must(
      await this.db
        .from('payment_transactions')
        .select('*')
        .eq('provider_order_id', providerOrderId)
        .maybeSingle(),
      'findPaymentByProviderOrderId'
    );
  }

  async upsertPaymentTransaction(txPayload) {
    if (txPayload.provider_order_id) {
      const existing = await this.findPaymentByProviderOrderId(txPayload.provider_order_id);
      if (existing) {
        return must(
          await this.db
            .from('payment_transactions')
            .update({
              provider_payment_id: txPayload.provider_payment_id ?? existing.provider_payment_id,
              status: txPayload.status,
              signature_verified: txPayload.signature_verified ?? existing.signature_verified,
              webhook_event_id: txPayload.webhook_event_id ?? existing.webhook_event_id,
              raw_metadata: txPayload.raw_metadata ?? existing.raw_metadata,
            })
            .eq('id', existing.id)
            .select('*')
            .single(),
          'updatePaymentTransaction'
        );
      }
    }

    return must(
      await this.db.from('payment_transactions').insert(txPayload).select('*').single(),
      'insertPaymentTransaction'
    );
  }

  async recordWebhookEventIfNew(eventPayload) {
    const existing = must(
      await this.db
        .from('payment_webhook_events')
        .select('*')
        .eq('webhook_event_id', eventPayload.webhook_event_id)
        .maybeSingle(),
      'checkWebhookDuplicate'
    );
    if (existing) return { duplicate: true, record: existing };

    const inserted = must(
      await this.db.from('payment_webhook_events').insert(eventPayload).select('*').single(),
      'insertWebhookEvent'
    );
    return { duplicate: false, record: inserted };
  }

  async markWebhookProcessed(webhookId, errorMsg = null) {
    await this.db
      .from('payment_webhook_events')
      .update({ processed_at: new Date().toISOString(), processing_error: errorMsg })
      .eq('id', webhookId);
  }

  // ---------- Printer Jobs ----------
  async createPrinterJobIfAbsent({ order, payloadSnapshot }) {
    const existing = must(
      await this.db
        .from('printer_jobs')
        .select('*')
        .eq('order_id', order.id)
        .in('status', ['queued', 'dispatched', 'printed'])
        .maybeSingle(),
      'checkExistingPrinterJob'
    );
    if (existing) return { created: false, job: existing };

    const job = must(
      await this.db
        .from('printer_jobs')
        .insert({
          order_id: order.id,
          brand_id: order.brand_id,
          outlet_id: order.outlet_id,
          status: 'queued',
          attempts: 0,
          payload_snapshot: payloadSnapshot,
        })
        .select('*')
        .single(),
      'insertPrinterJob'
    );
    return { created: true, job };
  }

  async listUnprintedJobs({ outletIds = null } = {}) {
    let q = this.db
      .from('printer_jobs')
      .select('*, orders(*, order_items(*))')
      .in('status', ['queued', 'dispatched'])
      .order('created_at', { ascending: true });
    if (Array.isArray(outletIds) && outletIds.length > 0) {
      q = q.in('outlet_id', outletIds);
    }
    return must(await q, 'listUnprintedJobs') || [];
  }

  async markPrinterJobStatus({ orderNumber, status = 'printed', lastError = null }) {
    const order = await this.getOrderByNumber(orderNumber);
    if (!order) return null;

    const job = must(
      await this.db
        .from('printer_jobs')
        .select('*')
        .eq('order_id', order.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      'findLatestPrinterJob'
    );
    if (!job) return null;

    const patch = {
      status,
      attempts: Number(job.attempts || 0) + 1,
      last_error: lastError,
      ...(status === 'printed' ? { printed_at: new Date().toISOString() } : {}),
    };

    return must(
      await this.db.from('printer_jobs').update(patch).eq('id', job.id).select('*').single(),
      'updatePrinterJob'
    );
  }

  // ---------- Payments, Reports, Staff, Customers, RBAC & Settings ----------
  async listPaymentOverview({ brandIds = null, outletId = null } = {}) {
    let cfgQ = this.db
      .from('payment_configurations')
      .select('id, brand_id, provider, public_key_id, cod_enabled, upi_enabled, card_enabled, is_live_mode, is_active, updated_at');
    let txQ = this.db
      .from('payment_transactions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    let refQ = this.db
      .from('refunds')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (Array.isArray(brandIds) && brandIds.length > 0) {
      cfgQ = cfgQ.in('brand_id', brandIds);
      txQ = txQ.in('brand_id', brandIds);
      refQ = refQ.in('brand_id', brandIds);
    }
    if (outletId) {
      txQ = txQ.eq('outlet_id', outletId);
    }

    const [cfgRes, txRes, refRes] = await Promise.all([cfgQ, txQ, refQ]);
    return {
      configs: must(cfgRes, 'listPaymentConfigs') || [],
      transactions: must(txRes, 'listPaymentTransactions') || [],
      refunds: must(refRes, 'listRefunds') || [],
    };
  }

  async listSalesReportOrders({ brandIds = null, outletId = null, from = null, to = null } = {}) {
    let q = this.db
      .from('orders')
      .select('id, order_number, brand_id, outlet_id, subtotal_paise, tax_paise, discount_paise, total_paise, status, payment_status, payment_method, placed_at')
      .order('placed_at', { ascending: false })
      .limit(500);
    if (Array.isArray(brandIds) && brandIds.length > 0) q = q.in('brand_id', brandIds);
    if (outletId) q = q.eq('outlet_id', outletId);
    if (from) q = q.gte('placed_at', from);
    if (to) q = q.lte('placed_at', to);
    return must(await q, 'listSalesReportOrders') || [];
  }

  async listStaff({ brandId = null, outletId = null } = {}) {
    let q = this.db.from('staff_members').select('*').order('full_name', { ascending: true });
    if (brandId) q = q.eq('brand_id', brandId);
    if (outletId) q = q.eq('outlet_id', outletId);
    return must(await q, 'listStaff') || [];
  }

  async getStaffById(staffId) {
    return must(
      await this.db.from('staff_members').select('*').eq('id', staffId).maybeSingle(),
      'getStaffById'
    );
  }

  async createStaffMember({ brandId, outletId, fullName, phone = '', designation, shiftLabel = 'General', isActive = true }) {
    return must(
      await this.db
        .from('staff_members')
        .insert({
          brand_id: brandId,
          outlet_id: outletId,
          full_name: fullName,
          phone,
          designation,
          shift_label: shiftLabel,
          is_active: isActive,
        })
        .select('*')
        .single(),
      'createStaffMember'
    );
  }

  async updateStaffMember(staffId, patch) {
    const allowed = {};
    if (patch.fullName !== undefined) allowed.full_name = patch.fullName;
    if (patch.phone !== undefined) allowed.phone = patch.phone;
    if (patch.designation !== undefined) allowed.designation = patch.designation;
    if (patch.shiftLabel !== undefined) allowed.shift_label = patch.shiftLabel;
    if (patch.isActive !== undefined) allowed.is_active = patch.isActive;
    return must(
      await this.db.from('staff_members').update(allowed).eq('id', staffId).select('*').single(),
      'updateStaffMember'
    );
  }

  async listCustomers(limit = 100) {
    return (
      must(
        await this.db.from('customers').select('*').order('created_at', { ascending: false }).limit(limit),
        'listCustomers'
      ) || []
    );
  }

  async listRolePermissionMatrix() {
    const [rolesRes, permsRes, rpRes] = await Promise.all([
      this.db.from('roles').select('*').order('code', { ascending: true }),
      this.db.from('permissions').select('*').order('code', { ascending: true }),
      this.db.from('role_permissions').select('*'),
    ]);
    return {
      roles: must(rolesRes, 'listRoles') || [],
      permissions: must(permsRes, 'listPermissions') || [],
      rolePermissions: must(rpRes, 'listRolePermissions') || [],
    };
  }

  async listUserAssignments({ brandId = null } = {}) {
    let q = this.db
      .from('user_assignments')
      .select('id, user_id, brand_id, outlet_id, is_active, created_at, roles(code, name), user_profiles(email, full_name)')
      .order('created_at', { ascending: false });
    if (brandId) q = q.eq('brand_id', brandId);
    return must(await q, 'listUserAssignments') || [];
  }

  async updateOutletSettings(outletId, patch) {
    const allowed = {};
    if (patch.operationalStatus !== undefined) allowed.operational_status = patch.operationalStatus;
    if (patch.supportsTakeaway !== undefined) allowed.supports_takeaway = patch.supportsTakeaway;
    if (patch.supportsDelivery !== undefined) allowed.supports_delivery = patch.supportsDelivery;
    if (patch.baseDeliveryFeePaise !== undefined) allowed.base_delivery_fee_paise = patch.baseDeliveryFeePaise;
    if (patch.freeDeliveryAbovePaise !== undefined) allowed.free_delivery_above_paise = patch.freeDeliveryAbovePaise;
    if (patch.deliveryRadiusKm !== undefined) allowed.delivery_radius_km = patch.deliveryRadiusKm;
    return must(
      await this.db.from('outlets').update(allowed).eq('id', outletId).select('*').single(),
      'updateOutletSettings'
    );
  }

  async createOutlet({
    brandId,
    code,
    name,
    addressLine = '',
    zone = '',
    city = 'Lucknow',
    pincode = '226012',
    deliveryRadiusKm = 6,
    supportsTakeaway = true,
    supportsDelivery = true,
  }) {
    const created = must(
      await this.db
        .from('outlets')
        .insert({
          brand_id: brandId,
          code,
          name,
          address_line: addressLine,
          zone,
          city,
          pincode,
          delivery_radius_km: deliveryRadiusKm,
          operational_status: 'open',
          supports_takeaway: supportsTakeaway,
          supports_delivery: supportsDelivery,
          is_active: true,
        })
        .select('*')
        .single(),
      'createOutlet'
    );

    const hoursRows = Array.from({ length: 7 }, (_, day) => ({
      outlet_id: created.id,
      brand_id: brandId,
      day_of_week: day,
      open_time: '06:00:00',
      close_time: '23:30:00',
      is_closed: false,
    }));
    await this.db.from('outlet_operating_hours').upsert(hoursRows, {
      onConflict: 'outlet_id,day_of_week',
    });

    const { data: products } = await this.db
      .from('products')
      .select('id')
      .eq('brand_id', brandId)
      .is('deleted_at', null);

    if (products && products.length > 0) {
      const availRows = products.map((p) => ({
        outlet_id: created.id,
        product_id: p.id,
        brand_id: brandId,
        is_available: true,
        manual_status: 'in_stock',
        auto_stock_status: 'healthy',
        reason: 'Outlet initialization baseline',
      }));
      await this.db
        .from('outlet_product_availability')
        .upsert(availRows, { onConflict: 'outlet_id,product_id', ignoreDuplicates: true });
    }

    return created;
  }

  // ---------- Admin Auditing & Operations ----------
  async writeAuditLog({ actorUserId, actorRole = null, action, targetTable, targetId, brandId = null, outletId = null, oldData = null, newData = null }) {
    await this.db.from('audit_logs').insert({
      actor_user_id: normalizeActorUuid(actorUserId),
      actor_role_snapshot: actorRole || (actorUserId && !UUID_REGEX.test(actorUserId) ? String(actorUserId) : null),
      action,
      target_table: targetTable,
      target_id: String(targetId),
      brand_id: brandId,
      outlet_id: outletId,
      old_data: oldData,
      new_data: newData,
    });
  }

  async listAuditLogs({ brandId = null, outletId = null, limit = 100 } = {}) {
    let q = this.db
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (brandId) q = q.eq('brand_id', brandId);
    if (outletId) q = q.eq('outlet_id', outletId);
    return must(await q, 'listAuditLogs') || [];
  }

  async checkDatabaseHealth() {
    const started = Date.now();
    if (!this._client && !isSupabaseServerConfigured()) {
      return {
        configured: false,
        connected: false,
        mode: 'unconfigured',
        latencyMs: null,
        brandsCount: 0,
        brandSlugs: [],
        error: 'SUPABASE_SERVICE_ROLE_KEY is not configured on central Express backend.',
      };
    }

    try {
      const { data, error } = await this.db
        .from('brands')
        .select('id, slug')
        .is('deleted_at', null);

      const latencyMs = Date.now() - started;
      if (error) {
        return {
          configured: true,
          connected: false,
          mode: 'error',
          latencyMs,
          brandsCount: 0,
          brandSlugs: [],
          error: error.code ? `${error.code}: ${error.message}` : error.message,
        };
      }

      const rows = data || [];
      return {
        configured: true,
        connected: true,
        mode: 'postgresql',
        latencyMs,
        brandsCount: rows.length,
        brandSlugs: rows.map((b) => b.slug),
        error: null,
      };
    } catch (err) {
      return {
        configured: true,
        connected: false,
        mode: 'error',
        latencyMs: Date.now() - started,
        brandsCount: 0,
        brandSlugs: [],
        error: err instanceof Error ? err.message : 'Database connectivity check failed.',
      };
    }
  }
}

module.exports = {
  SupabaseRepository,
};
