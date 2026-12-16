const crypto = require('crypto');

/**
 * In-memory PostgreSQL-compatible test repository implementing the exact interface of
 * SupabaseRepository so Express routes, middleware, webhooks, RBAC, and printer jobs
 * can be end-to-end integration tested without external network calls.
 */
class InMemoryPlatformRepository {
  constructor() {
    this.brands = [
      {
        id: '20000000-0000-0000-0000-000000000001',
        slug: 'tbh',
        name: 'The Biryani Heritage',
        short_name: 'TBH',
        accent_hex: '#FF7900',
        order_prefix: 'TBH',
        order_seq: 100,
        gst_rate_bps: 0,
        is_active: true,
        deleted_at: null,
      },
      {
        id: '20000000-0000-0000-0000-000000000002',
        slug: 'bawaal',
        name: 'The Bawaal Food',
        short_name: 'BAWAAAL',
        accent_hex: '#D92720',
        order_prefix: 'BWL',
        order_seq: 50,
        gst_rate_bps: 500,
        is_active: true,
        deleted_at: null,
      },
      {
        id: '20000000-0000-0000-0000-000000000003',
        slug: 'crave-it',
        name: 'Crave It',
        short_name: 'CRAVE',
        accent_hex: '#FFBE0B',
        order_prefix: 'CRV',
        order_seq: 10,
        gst_rate_bps: 500,
        is_active: true,
        deleted_at: null,
      },
    ];

    this.outlets = [
      {
        id: '30000000-0000-0000-0000-000000000001',
        brand_id: '20000000-0000-0000-0000-000000000001',
        code: 'TBH-LCKO-01',
        name: 'TBH LDA Colony',
        address_line: 'Power House Chauraha, LDA Colony, Lucknow',
        pincode: '226012',
        timezone: 'Asia/Kolkata',
        base_delivery_fee_paise: 3500,
        free_delivery_above_paise: 49900,
        is_active: true,
        deleted_at: null,
      },
      {
        id: '30000000-0000-0000-0000-000000000002',
        brand_id: '20000000-0000-0000-0000-000000000001',
        code: 'TBH-GOMTI-02',
        name: 'TBH Gomti Nagar',
        address_line: 'Gomti Nagar, Lucknow',
        pincode: '226010',
        timezone: 'Asia/Kolkata',
        base_delivery_fee_paise: 3500,
        free_delivery_above_paise: 49900,
        is_active: true,
        deleted_at: null,
      },
      {
        id: '30000000-0000-0000-0000-000000000003',
        brand_id: '20000000-0000-0000-0000-000000000002',
        code: 'BWL-LCKO-01',
        name: 'Bawaal Food LDA Colony',
        address_line: 'Power House Chauraha, LDA Colony, Lucknow',
        pincode: '226012',
        timezone: 'Asia/Kolkata',
        base_delivery_fee_paise: 3000,
        free_delivery_above_paise: 49900,
        is_active: true,
        deleted_at: null,
      },
      {
        id: '30000000-0000-0000-0000-000000000004',
        brand_id: '20000000-0000-0000-0000-000000000003',
        code: 'CRV-LCKO-01',
        name: 'Crave It Central Kitchen',
        address_line: 'Hazratganj, Lucknow',
        pincode: '226001',
        timezone: 'Asia/Kolkata',
        base_delivery_fee_paise: 2000,
        free_delivery_above_paise: 49900,
        is_active: true,
        deleted_at: null,
      },
    ];

    this.categories = [
      { id: '40000000-0000-0000-0000-000000000001', brand_id: '20000000-0000-0000-0000-000000000001', slug: 'biryanis', name: 'Biryanis', is_active: true, deleted_at: null },
      { id: '40000000-0000-0000-0000-000000000002', brand_id: '20000000-0000-0000-0000-000000000002', slug: 'rolls', name: 'Rolls', is_active: true, deleted_at: null },
      { id: '40000000-0000-0000-0000-000000000003', brand_id: '20000000-0000-0000-0000-000000000003', slug: 'momos', name: 'Momos & Bowls', is_active: true, deleted_at: null },
    ];

    this.products = [
      { id: '50000000-0000-0000-0000-000000000001', brand_id: '20000000-0000-0000-0000-000000000001', category_id: '40000000-0000-0000-0000-000000000001', sku: 'TBH-MUT-BIR', name: 'Awadhi Mutton Biryani', is_veg: false, is_archived: false },
      { id: '50000000-0000-0000-0000-000000000002', brand_id: '20000000-0000-0000-0000-000000000002', category_id: '40000000-0000-0000-0000-000000000002', sku: 'BWL-CHK-ROL', name: 'Smoky Chicken Kathi Roll', is_veg: false, is_archived: false },
      { id: '50000000-0000-0000-0000-000000000003', brand_id: '20000000-0000-0000-0000-000000000003', category_id: '40000000-0000-0000-0000-000000000003', sku: 'CRV-TAN-MOM', name: 'Tandoori Paneer Momos', price_paise: 18000, is_veg: true, is_archived: false },
    ];

    this.variants = [
      { id: '51000000-0000-0000-0000-000000000001', product_id: '50000000-0000-0000-0000-000000000001', brand_id: '20000000-0000-0000-0000-000000000001', portion_key: 'half', label: 'Half Plate', price_paise: 22000, is_default: false, is_active: true },
      { id: '51000000-0000-0000-0000-000000000002', product_id: '50000000-0000-0000-0000-000000000001', brand_id: '20000000-0000-0000-0000-000000000001', portion_key: 'full', label: 'Full Plate', price_paise: 42000, is_default: true, is_active: true },
      { id: '51000000-0000-0000-0000-000000000003', product_id: '50000000-0000-0000-0000-000000000002', brand_id: '20000000-0000-0000-0000-000000000002', portion_key: 'full', label: 'Full Roll', price_paise: 12000, is_default: true, is_active: true },
      { id: '51000000-0000-0000-0000-000000000004', product_id: '50000000-0000-0000-0000-000000000003', brand_id: '20000000-0000-0000-0000-000000000003', portion_key: 'full', label: 'Full Plate (8 pcs)', price_paise: 18000, is_default: true, is_active: true },
    ];

    this.availability = [
      { outlet_id: '30000000-0000-0000-0000-000000000001', brand_id: '20000000-0000-0000-0000-000000000001', product_id: '50000000-0000-0000-0000-000000000001', is_available: true, manual_status: 'in_stock' },
      { outlet_id: '30000000-0000-0000-0000-000000000002', brand_id: '20000000-0000-0000-0000-000000000001', product_id: '50000000-0000-0000-0000-000000000001', is_available: true, manual_status: 'in_stock' },
    ];

    this.offers = [
      {
        id: '90000000-0000-0000-0000-000000000001',
        internal_code: 'TBH20',
        name: '20% Off TBH',
        status: 'active',
        brand_scope_mode: 'specific',
        outlet_scope_mode: 'all_of_selected_brands',
        product_scope_mode: 'all',
        discount_kind: 'percentage',
        percentage_value: 20,
        min_order_paise: 20000,
        max_discount_cap_paise: 10000,
        start_date: '2025-01-01',
        end_date: '2099-12-31',
        brand_targets: [{ offer_id: '90000000-0000-0000-0000-000000000001', brand_id: '20000000-0000-0000-0000-000000000001' }],
        outlet_targets: [{ offer_id: '90000000-0000-0000-0000-000000000001', outlet_id: '30000000-0000-0000-0000-000000000002', target_mode: 'exclude' }],
        product_targets: [],
      },
      {
        id: '90000000-0000-0000-0000-000000000002',
        internal_code: 'EXPIRED50',
        name: 'Expired Promo',
        status: 'expired',
        brand_scope_mode: 'all',
        outlet_scope_mode: 'all_of_selected_brands',
        product_scope_mode: 'all',
        discount_kind: 'flat',
        flat_amount_paise: 5000,
        min_order_paise: 10000,
        start_date: '2020-01-01',
        end_date: '2020-02-01',
        brand_targets: [],
        outlet_targets: [],
        product_targets: [],
      },
    ];

    this.addonGroups = [
      { id: '52000000-0000-0000-0000-000000000001', brand_id: '20000000-0000-0000-0000-000000000001', name: 'Accompaniments', min_select: 0, max_select: 2, is_required: false },
    ];
    this.addons = [
      { id: '53000000-0000-0000-0000-000000000001', addon_group_id: '52000000-0000-0000-0000-000000000001', brand_id: '20000000-0000-0000-0000-000000000001', name: 'Burhani Raita', price_paise: 4000, is_veg: true, is_active: true },
    ];
    this.productImages = [];
    this.productAddonLinks = [];
    this.soldOutRecords = [];
    this.inventoryItems = [
      { id: '60000000-0000-0000-0000-000000000001', brand_id: '20000000-0000-0000-0000-000000000001', outlet_id: '30000000-0000-0000-0000-000000000001', sku: 'ING-BASMATI', name: 'Aged Basmati Rice', unit: 'kg', current_qty: 25, reorder_threshold: 10 },
    ];
    this.reorders = [];
    this.staff = [
      { id: '70000000-0000-0000-0000-000000000001', brand_id: '20000000-0000-0000-0000-000000000001', outlet_id: '30000000-0000-0000-0000-000000000001', full_name: 'Raza Khan', phone: '+919911111111', designation: 'Head Khansama', shift_label: 'Morning', is_active: true },
    ];
    this.paymentConfigs = [
      { id: '80000000-0000-0000-0000-000000000001', brand_id: '20000000-0000-0000-0000-000000000001', provider: 'razorpay', public_key_id: 'rzp_test_tbh', cod_enabled: true, upi_enabled: true, card_enabled: true, is_live_mode: false, is_active: true },
    ];
    this.refunds = [];

    this.operators = new Map([
      ['user-super', { profile: { id: 'user-super', email: 'super@test', full_name: 'Super Admin' }, customer: null, assignments: [{ is_active: true, brand_id: null, outlet_id: null, roles: { code: 'super_admin' } }], roleCodes: ['super_admin'], permissions: ['orders:manage', 'menu:manage', 'inventory:manage', 'availability:manage', 'offers:manage', 'payments:view', 'customers:view', 'analytics:view', 'staff:manage', 'settings:manage', 'auth:manage'], isSuperAdmin: true, hasGlobalBrandScope: true }],
      ['user-tbh-admin', { profile: { id: 'user-tbh-admin', email: 'tbh-admin@test', full_name: 'TBH Brand Admin' }, customer: null, assignments: [{ is_active: true, brand_id: '20000000-0000-0000-0000-000000000001', outlet_id: null, roles: { code: 'brand_admin' } }], roleCodes: ['brand_admin'], permissions: ['orders:manage', 'menu:manage', 'inventory:manage', 'availability:manage', 'offers:manage', 'payments:view', 'customers:view', 'analytics:view', 'staff:manage', 'settings:manage'], isSuperAdmin: false, hasGlobalBrandScope: false }],
      ['user-tbh-outlet-a', { profile: { id: 'user-tbh-outlet-a', email: 'tbh-a@test', full_name: 'TBH Outlet A Mgr' }, customer: null, assignments: [{ is_active: true, brand_id: '20000000-0000-0000-0000-000000000001', outlet_id: '30000000-0000-0000-0000-000000000001', roles: { code: 'outlet_manager' } }], roleCodes: ['outlet_manager'], permissions: ['orders:manage', 'availability:manage', 'inventory:manage', 'customers:view', 'staff:manage', 'settings:manage'], isSuperAdmin: false, hasGlobalBrandScope: false }],
      ['user-kitchen-a', { profile: { id: 'user-kitchen-a', email: 'kitchen@test', full_name: 'Kitchen Op' }, customer: null, assignments: [{ is_active: true, brand_id: '20000000-0000-0000-0000-000000000001', outlet_id: '30000000-0000-0000-0000-000000000001', roles: { code: 'kitchen_staff' } }], roleCodes: ['kitchen_staff'], permissions: ['dashboard:view', 'orders:manage', 'availability:manage', 'printer:dispatch'], isSuperAdmin: false, hasGlobalBrandScope: false }],
      ['user-offer-mgr', { profile: { id: 'user-offer-mgr', email: 'offers@test', full_name: 'Offer Mgr' }, customer: null, assignments: [{ is_active: true, brand_id: null, outlet_id: null, roles: { code: 'offer_manager' } }], roleCodes: ['offer_manager'], permissions: ['dashboard:view', 'offers:manage', 'analytics:view'], isSuperAdmin: false, hasGlobalBrandScope: false }],
      ['user-bawaal-admin', { profile: { id: 'user-bawaal-admin', email: 'bawaal@test', full_name: 'Bawaal Brand Admin' }, customer: null, assignments: [{ is_active: true, brand_id: '20000000-0000-0000-0000-000000000002', outlet_id: null, roles: { code: 'brand_admin' } }], roleCodes: ['brand_admin'], permissions: ['orders:manage', 'menu:manage', 'inventory:manage', 'availability:manage', 'payments:view', 'analytics:view', 'auth:manage'], isSuperAdmin: false, hasGlobalBrandScope: false }],
      ['user-cust-1', { profile: null, customer: { id: 'cust-1', auth_user_id: 'user-cust-1', phone: '+919900000001', full_name: 'Cust One', email: 'c1@test.com' }, assignments: [], roleCodes: ['customer'], permissions: [], isSuperAdmin: false, hasGlobalBrandScope: false }],
      ['user-cust-2', { profile: null, customer: { id: 'cust-2', auth_user_id: 'user-cust-2', phone: '+919900000002', full_name: 'Cust Two', email: 'c2@test.com' }, assignments: [], roleCodes: ['customer'], permissions: [], isSuperAdmin: false, hasGlobalBrandScope: false }],
    ]);

    this.customers = [
      { id: 'cust-1', auth_user_id: 'user-cust-1', phone: '+919900000001', full_name: 'Cust One', email: 'c1@test.com' },
      { id: 'cust-2', auth_user_id: 'user-cust-2', phone: '+919900000002', full_name: 'Cust Two', email: 'c2@test.com' },
    ];
    this.customerAddresses = [];
    this.orders = [];
    this.paymentTransactions = [];
    this.webhookEvents = [];
    this.printerJobs = [];
    this.loyaltyLedger = [];
    this.offerRedemptions = [];
    this.auditLogs = [];

    this.db = {
      from: (table) => ({
        upsert: async (row) => {
          if (table === 'loyalty_ledger') {
            if (!this.loyaltyLedger.some((l) => l.order_id === row.order_id)) {
              this.loyaltyLedger.push(row);
            }
          }
          return { data: row, error: null };
        },
      }),
    };
  }

  async getOperatorAuthContext(userId) {
    return (
      this.operators.get(userId) || {
        profile: null,
        customer: null,
        assignments: [],
        roleCodes: [],
        permissions: [],
        isSuperAdmin: false,
        hasGlobalBrandScope: false,
      }
    );
  }

  async getOrCreateCustomerByPhone({ phone, authUserId = null, fullName = '', email = '' }) {
    let found = this.customers.find((c) => (authUserId && c.auth_user_id === authUserId) || (phone && c.phone === phone));
    if (!found) {
      found = { id: crypto.randomUUID(), auth_user_id: authUserId, phone: phone || `guest-${crypto.randomUUID()}`, full_name: fullName, email: email || null };
      this.customers.push(found);
    } else if (authUserId && !found.auth_user_id) {
      found.auth_user_id = authUserId;
      if (fullName && !found.full_name) found.full_name = fullName;
      if (email && !found.email) found.email = email;
    }
    return found;
  }

  async findCustomerByPhone(phone) {
    return this.customers.find((c) => c.phone === phone) || null;
  }

  async findCustomerByEmail(email) {
    const clean = String(email || '').trim().toLowerCase();
    return this.customers.find((c) => String(c.email || '').trim().toLowerCase() === clean) || null;
  }

  async listBrands() { return this.brands; }
  async getBrandBySlugOrId(id) { return this.brands.find((b) => b.slug === id || b.id === id) || null; }
  async listOutlets({ brandId = null } = {}) { return brandId ? this.outlets.filter((o) => o.brand_id === brandId) : this.outlets; }
  async getOutletByIdOrCode(id) { return this.outlets.find((o) => o.id === id || o.code === id) || null; }
  async listCategories(brandId, { includeInactive = false } = {}) {
    return this.categories.filter(
      (c) => c.brand_id === brandId && !c.deleted_at && (includeInactive || c.is_active !== false)
    );
  }
  async listOutletServiceAreas() { return []; }
  async listOutletHours() { return []; }

  async getBrandMenuHydrated(brandId, outletId) {
    return {
      categories: this.categories.filter((c) => c.brand_id === brandId && !c.deleted_at && c.is_active !== false),
      products: this.products.filter((p) => p.brand_id === brandId && !p.is_archived && !p.deleted_at),
      variants: this.variants.filter((v) => v.brand_id === brandId && v.is_active !== false),
      addonGroups: this.addonGroups.filter((g) => g.brand_id === brandId),
      addons: this.addons.filter((a) => a.brand_id === brandId && a.is_active !== false),
      productAddonLinks: this.productAddonLinks.filter((l) => l.brand_id === brandId),
      images: this.productImages.filter((i) => i.brand_id === brandId),
      availability: outletId ? this.availability.filter((a) => a.outlet_id === outletId) : [],
    };
  }

  async setOutletProductAvailability({ outletId, brandId, productId, isAvailable, manualStatus, reason, actorUserId }) {
    const idx = this.availability.findIndex((a) => a.outlet_id === outletId && a.product_id === productId);
    const prev = idx >= 0 ? this.availability[idx].is_available : null;
    const rec = { outlet_id: outletId, brand_id: brandId, product_id: productId, is_available: isAvailable, manual_status: manualStatus, reason, updated_at: new Date().toISOString() };
    if (idx >= 0) this.availability[idx] = rec;
    else this.availability.push(rec);
    this.soldOutRecords.unshift({
      id: crypto.randomUUID(),
      outlet_id: outletId,
      brand_id: brandId,
      product_id: productId,
      previous_available: prev,
      new_available: isAvailable,
      manual_status: manualStatus,
      reason: reason || '',
      changed_by: actorUserId || null,
      changed_at: new Date().toISOString(),
    });
    return rec;
  }

  async listSoldOutHistory(outletId) {
    return this.soldOutRecords.filter((r) => r.outlet_id === outletId);
  }

  async getCategoryById(id) { return this.categories.find((c) => c.id === id && !c.deleted_at) || null; }
  async createCategory({ brandId, slug, name, sortOrder = 0, imageUrl = null, isActive = true }) {
    const rec = { id: crypto.randomUUID(), brand_id: brandId, slug, name, sort_order: sortOrder, image_url: imageUrl, is_active: isActive, deleted_at: null };
    this.categories.push(rec);
    return rec;
  }
  async updateCategory(id, patch) {
    const c = this.categories.find((x) => x.id === id);
    if (!c) return null;
    if (patch.name !== undefined) c.name = patch.name;
    if (patch.slug !== undefined) c.slug = patch.slug;
    if (patch.sortOrder !== undefined) c.sort_order = patch.sortOrder;
    if (patch.imageUrl !== undefined) c.image_url = patch.imageUrl;
    if (patch.isActive !== undefined) c.is_active = patch.isActive;
    return c;
  }
  async archiveCategory(id) {
    const c = this.categories.find((x) => x.id === id);
    if (!c) return null;
    c.is_active = false;
    c.deleted_at = new Date().toISOString();
    return c;
  }

  async getProductById(id) { return this.products.find((p) => p.id === id && !p.deleted_at) || null; }
  async listAdminProducts(brandId) {
    return this.products
      .filter((p) => p.brand_id === brandId && !p.deleted_at)
      .map((p) => ({
        ...p,
        variants: this.variants.filter((v) => v.product_id === p.id),
        images: this.productImages.filter((i) => i.product_id === p.id),
        addon_group_ids: this.productAddonLinks.filter((l) => l.product_id === p.id).map((l) => l.addon_group_id),
      }));
  }
  async createProduct(payload) {
    const p = {
      id: crypto.randomUUID(),
      brand_id: payload.brandId,
      category_id: payload.categoryId,
      sku: payload.sku,
      name: payload.name,
      description: payload.description || '',
      is_veg: payload.isVeg !== false,
      image_url: payload.imageUrl || null,
      prep_time_mins: payload.prepTimeMins || 20,
      is_bestseller: Boolean(payload.isBestseller),
      is_chef_special: Boolean(payload.isChefSpecial),
      is_spicy: Boolean(payload.isSpicy),
      is_archived: false,
      deleted_at: null,
    };
    this.products.push(p);
    const createdVariants = (payload.variants || []).map((v, idx) => {
      const nv = {
        id: crypto.randomUUID(),
        product_id: p.id,
        brand_id: payload.brandId,
        portion_key: v.portionKey,
        label: v.label,
        price_paise: v.pricePaise,
        original_price_paise: v.originalPricePaise ?? null,
        is_default: v.isDefault ?? idx === 0,
        is_active: true,
      };
      this.variants.push(nv);
      return nv;
    });
    if (payload.imageUrl) {
      this.productImages.push({ id: crypto.randomUUID(), product_id: p.id, brand_id: payload.brandId, public_url: payload.imageUrl, is_primary: true });
    }
    return { ...p, variants: createdVariants, addon_group_ids: payload.addonGroupIds || [] };
  }
  async updateProduct(productId, brandId, patch) {
    const p = this.products.find((x) => x.id === productId);
    if (!p) return null;
    if (patch.categoryId !== undefined) p.category_id = patch.categoryId;
    if (patch.sku !== undefined) p.sku = patch.sku;
    if (patch.name !== undefined) p.name = patch.name;
    if (patch.description !== undefined) p.description = patch.description;
    if (patch.isVeg !== undefined) p.is_veg = patch.isVeg;
    if (patch.imageUrl !== undefined) p.image_url = patch.imageUrl;
    if (patch.prepTimeMins !== undefined) p.prep_time_mins = patch.prepTimeMins;
    if (patch.isArchived !== undefined) p.is_archived = patch.isArchived;
    if (Array.isArray(patch.variants)) {
      for (const v of patch.variants) {
        const ex = this.variants.find((x) => x.product_id === productId && x.portion_key === v.portionKey);
        if (ex) {
          ex.label = v.label;
          ex.price_paise = v.pricePaise;
          ex.is_active = v.isActive !== false;
        } else {
          this.variants.push({ id: crypto.randomUUID(), product_id: productId, brand_id: brandId, portion_key: v.portionKey, label: v.label, price_paise: v.pricePaise, is_active: true });
        }
      }
    }
    const list = await this.listAdminProducts(brandId);
    return list.find((x) => x.id === productId) || p;
  }
  async archiveProduct(productId) {
    const p = this.products.find((x) => x.id === productId);
    if (!p) return null;
    p.is_archived = true;
    p.deleted_at = new Date().toISOString();
    return p;
  }
  async updateVariantById(variantId, patch) {
    const v = this.variants.find((x) => x.id === variantId);
    if (!v) return null;
    if (patch.label !== undefined) v.label = patch.label;
    if (patch.pricePaise !== undefined) v.price_paise = patch.pricePaise;
    if (patch.isActive !== undefined) v.is_active = patch.isActive;
    return v;
  }
  async listAddonGroupsAndAddons(brandId) {
    return {
      addonGroups: this.addonGroups.filter((g) => g.brand_id === brandId),
      addons: this.addons.filter((a) => a.brand_id === brandId),
    };
  }
  async createAddonGroup({ brandId, name, minSelect = 0, maxSelect = 3, isRequired = false }) {
    const g = { id: crypto.randomUUID(), brand_id: brandId, name, min_select: minSelect, max_select: maxSelect, is_required: isRequired };
    this.addonGroups.push(g);
    return g;
  }
  async createAddon({ addonGroupId, brandId, name, pricePaise, isVeg = true, isActive = true }) {
    const a = { id: crypto.randomUUID(), addon_group_id: addonGroupId, brand_id: brandId, name, price_paise: pricePaise, is_veg: isVeg, is_active: isActive };
    this.addons.push(a);
    return a;
  }
  async updateAddon(id, patch) {
    const a = this.addons.find((x) => x.id === id);
    if (!a) return null;
    if (patch.name !== undefined) a.name = patch.name;
    if (patch.pricePaise !== undefined) a.price_paise = patch.pricePaise;
    if (patch.isActive !== undefined) a.is_active = patch.isActive;
    return a;
  }
  async deleteAddon(id) {
    const idx = this.addons.findIndex((x) => x.id === id);
    if (idx < 0) return null;
    return this.addons.splice(idx, 1)[0];
  }

  async listOutletInventoryItems(outletId) { return this.inventoryItems.filter((i) => i.outlet_id === outletId); }
  async getInventoryItemById(id) { return this.inventoryItems.find((i) => i.id === id) || null; }
  async createOutletInventoryItem(payload) {
    const rec = { id: crypto.randomUUID(), brand_id: payload.brandId, outlet_id: payload.outletId, sku: payload.sku, name: payload.name, unit: payload.unit, current_qty: payload.currentQty, reorder_threshold: payload.reorderThreshold };
    this.inventoryItems.push(rec);
    return rec;
  }
  async updateOutletInventoryItem(id, patch) {
    const item = this.inventoryItems.find((i) => i.id === id);
    if (!item) return null;
    if (patch.name !== undefined) item.name = patch.name;
    if (patch.unit !== undefined) item.unit = patch.unit;
    if (patch.currentQty !== undefined) item.current_qty = patch.currentQty;
    if (patch.reorderThreshold !== undefined) item.reorder_threshold = patch.reorderThreshold;
    return item;
  }
  async listOutletReorders(outletId) { return this.reorders.filter((r) => r.outlet_id === outletId); }
  async createOutletReorder(payload) {
    const r = { id: crypto.randomUUID(), brand_id: payload.brandId, outlet_id: payload.outletId, inventory_item_id: payload.inventoryItemId, requested_qty: payload.requestedQty, status: 'requested', notes: payload.notes, created_at: new Date().toISOString() };
    this.reorders.push(r);
    return r;
  }

  async createOffer(input) {
    const id = crypto.randomUUID();
    const rec = {
      id,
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
      start_date: input.startDate,
      end_date: input.endDate,
      brand_targets: (input.brandIds || []).map((bid) => ({ offer_id: id, brand_id: bid })),
      outlet_targets: (input.outletTargets || []).map((t) => ({ offer_id: id, outlet_id: t.outletId, brand_id: t.brandId, target_mode: t.targetMode || 'include' })),
      product_targets: (input.productTargets || []).map((t) => ({ offer_id: id, ...t })),
    };
    this.offers.unshift(rec);
    return rec;
  }
  async updateOffer(offerId, input) {
    const o = this.offers.find((x) => x.id === offerId);
    if (!o) return null;
    if (input.name !== undefined) o.name = input.name;
    if (input.status !== undefined) o.status = input.status;
    if (input.brandScopeMode !== undefined) o.brand_scope_mode = input.brandScopeMode;
    if (input.outletScopeMode !== undefined) o.outlet_scope_mode = input.outletScopeMode;
    if (Array.isArray(input.brandIds)) o.brand_targets = input.brandIds.map((bid) => ({ offer_id: offerId, brand_id: bid }));
    if (Array.isArray(input.outletTargets)) o.outlet_targets = input.outletTargets.map((t) => ({ offer_id: offerId, outlet_id: t.outletId, brand_id: t.brandId, target_mode: t.targetMode || 'include' }));
    return o;
  }
  async updateOfferStatus(offerId, status) {
    const o = this.offers.find((x) => x.id === offerId);
    if (!o) return null;
    o.status = status;
    return o;
  }
  async listOfferRedemptions(offerId = null) {
    return offerId ? this.offerRedemptions.filter((r) => r.offer_id === offerId) : this.offerRedemptions;
  }

  async listOffers({ status = null } = {}) {
    return status ? this.offers.filter((o) => o.status === status) : this.offers;
  }

  async getOfferByCodeOrId(code) {
    const up = String(code || '').trim().toUpperCase();
    return this.offers.find((o) => o.id === code || o.internal_code === up) || null;
  }

  async countOfferRedemptions(offerId, customerId) {
    return {
      totalCount: this.offerRedemptions.filter((r) => r.offer_id === offerId).length,
      customerCount: customerId
        ? this.offerRedemptions.filter((r) => r.offer_id === offerId && r.customer_id === customerId).length
        : 0,
    };
  }

  async countCustomerCompletedOrders(customerId) {
    return this.orders.filter((o) => o.customer_id === customerId && o.status !== 'cancelled').length;
  }

  async getLoyaltySummary(customerId) {
    const rows = this.loyaltyLedger.filter((r) => r.customer_id === customerId);
    const earned = rows.filter((r) => r.entry_type === 'earn_order').length;
    const claimed = rows.filter((r) => r.entry_type === 'redeem_ninth_free').length;
    const completedInCycle = earned - claimed * 8;
    return { totalPaidOrders: earned, freeOrdersClaimed: claimed, completedInCycle, isNinthOrderFree: completedInCycle >= 8 };
  }

  async findOrderByIdempotencyKey(key) {
    return this.orders.find((o) => o.idempotency_key === key) || null;
  }

  async generateBrandOrderNumber(brand) {
    brand.order_seq += 1;
    return `${brand.order_prefix}-${String(brand.order_seq).padStart(4, '0')}`;
  }

  async createOrderWithSnapshots({ orderPayload, itemsPayload, offerRedemptionPayload, loyaltyEntryType }) {
    const order = {
      id: crypto.randomUUID(),
      ...orderPayload,
      placed_at: new Date().toISOString(),
      order_items: itemsPayload.map((it) => ({ ...it, id: crypto.randomUUID() })),
      order_status_history: [{ to_status: orderPayload.status }],
    };
    this.orders.push(order);
    if (offerRedemptionPayload) {
      this.offerRedemptions.push({ ...offerRedemptionPayload, order_id: order.id });
    }
    if (loyaltyEntryType) {
      this.loyaltyLedger.push({ customer_id: order.customer_id, order_id: order.id, entry_type: loyaltyEntryType });
    }
    return order;
  }

  async getOrderById(id) { return this.orders.find((o) => o.id === id) || null; }
  async getOrderByNumber(num) { return this.orders.find((o) => o.order_number === num) || null; }
  async getOrdersByTokenPairs(pairs) {
    return this.orders.filter((o) => pairs.some((p) => p.id === o.order_number && p.token === o.order_token));
  }
  async listOrders({ brandId = null, outletId = null, customerId = null } = {}) {
    return this.orders
      .filter((o) => (!brandId || o.brand_id === brandId) && (!outletId || o.outlet_id === outletId) && (!customerId || o.customer_id === customerId))
      .map((o) => ({
        ...o,
        printer_job: this.printerJobs.find((j) => j.order_id === o.id) || null,
      }));
  }

  async listPaymentOverview({ brandIds = null, outletId = null } = {}) {
    return {
      configs: this.paymentConfigs.filter((c) => !brandIds || brandIds.includes(c.brand_id)),
      transactions: this.paymentTransactions.filter((t) => (!brandIds || brandIds.includes(t.brand_id)) && (!outletId || t.outlet_id === outletId)),
      refunds: this.refunds.filter((r) => !brandIds || brandIds.includes(r.brand_id)),
    };
  }

  async listSalesReportOrders({ brandIds = null, outletId = null } = {}) {
    return this.orders.filter((o) => (!brandIds || brandIds.includes(o.brand_id)) && (!outletId || o.outlet_id === outletId));
  }

  async listStaff({ brandId = null, outletId = null } = {}) {
    return this.staff.filter((s) => (!brandId || s.brand_id === brandId) && (!outletId || s.outlet_id === outletId));
  }
  async getStaffById(id) { return this.staff.find((s) => s.id === id) || null; }
  async createStaffMember(payload) {
    const rec = { id: crypto.randomUUID(), brand_id: payload.brandId, outlet_id: payload.outletId, full_name: payload.fullName, phone: payload.phone || '', designation: payload.designation, shift_label: payload.shiftLabel, is_active: payload.isActive !== false };
    this.staff.push(rec);
    return rec;
  }
  async updateStaffMember(id, patch) {
    const s = this.staff.find((x) => x.id === id);
    if (!s) return null;
    if (patch.fullName !== undefined) s.full_name = patch.fullName;
    if (patch.designation !== undefined) s.designation = patch.designation;
    if (patch.shiftLabel !== undefined) s.shift_label = patch.shiftLabel;
    if (patch.isActive !== undefined) s.is_active = patch.isActive;
    return s;
  }
  async listCustomers() { return this.customers; }
  async updateCustomerProfile(customerId, patch) {
    const c = this.customers.find((x) => x.id === customerId);
    if (!c) return null;
    Object.assign(c, patch);
    return c;
  }
  async listCustomerAddresses(customerId) {
    return this.customerAddresses.filter((a) => a.customer_id === customerId && !a.deleted_at);
  }
  async createCustomerAddress(customerId, payload) {
    const rec = { id: crypto.randomUUID(), customer_id: customerId, ...payload, deleted_at: null };
    this.customerAddresses.unshift(rec);
    return rec;
  }
  async deleteCustomerAddress(customerId, addressId) {
    const addr = this.customerAddresses.find((a) => a.customer_id === customerId && a.id === addressId);
    if (addr) addr.deleted_at = new Date().toISOString();
    return true;
  }
  async listRolePermissionMatrix() {
    return {
      roles: [
        { code: 'super_admin', name: 'Super Admin' },
        { code: 'brand_admin', name: 'Brand Admin' },
        { code: 'outlet_manager', name: 'Outlet Manager' },
        { code: 'kitchen_staff', name: 'Kitchen Staff' },
        { code: 'offer_manager', name: 'Offer Manager' },
      ],
      permissions: [],
      rolePermissions: [],
    };
  }
  async listUserAssignments({ brandId = null } = {}) {
    const rows = [];
    for (const [uid, op] of this.operators.entries()) {
      for (const a of op.assignments) {
        if (!brandId || a.brand_id === brandId) rows.push({ user_id: uid, ...a, user_profiles: op.profile });
      }
    }
    return rows;
  }
  async updateOutletSettings(outletId, patch) {
    const o = this.outlets.find((x) => x.id === outletId);
    if (!o) return null;
    if (patch.operationalStatus !== undefined) o.operational_status = patch.operationalStatus;
    if (patch.baseDeliveryFeePaise !== undefined) o.base_delivery_fee_paise = patch.baseDeliveryFeePaise;
    return o;
  }
  async updateOrderState({ orderId, nextStatus, nextPaymentStatus }) {
    const o = this.orders.find((x) => x.id === orderId);
    if (!o) return null;
    if (nextStatus) o.status = nextStatus;
    if (nextPaymentStatus) o.payment_status = nextPaymentStatus;
    return o;
  }

  async getBrandPaymentConfig() { return null; }
  async findPaymentByProviderPaymentId(pid) { return this.paymentTransactions.find((p) => p.provider_payment_id === pid) || null; }
  async findPaymentByProviderOrderId(oid) { return this.paymentTransactions.find((p) => p.provider_order_id === oid) || null; }

  async upsertPaymentTransaction(tx) {
    const idx = tx.provider_order_id
      ? this.paymentTransactions.findIndex((p) => p.provider_order_id === tx.provider_order_id)
      : -1;
    if (idx >= 0) {
      this.paymentTransactions[idx] = { ...this.paymentTransactions[idx], ...tx };
      return this.paymentTransactions[idx];
    }
    const created = { id: crypto.randomUUID(), ...tx };
    this.paymentTransactions.push(created);
    return created;
  }

  async recordWebhookEventIfNew(evt) {
    const existing = this.webhookEvents.find((e) => e.webhook_event_id === evt.webhook_event_id);
    if (existing) return { duplicate: true, record: existing };
    const rec = { id: crypto.randomUUID(), ...evt };
    this.webhookEvents.push(rec);
    return { duplicate: false, record: rec };
  }

  async markWebhookProcessed(id, err) {
    const rec = this.webhookEvents.find((e) => e.id === id);
    if (rec) rec.processing_error = err || null;
  }

  async createPrinterJobIfAbsent({ order, payloadSnapshot }) {
    const existing = this.printerJobs.find((j) => j.order_id === order.id);
    if (existing) return { created: false, job: existing };
    const job = {
      id: crypto.randomUUID(),
      order_id: order.id,
      brand_id: order.brand_id,
      outlet_id: order.outlet_id,
      status: 'queued',
      attempts: 0,
      payload_snapshot: payloadSnapshot,
    };
    this.printerJobs.push(job);
    return { created: true, job };
  }

  async listUnprintedJobs({ outletIds = null } = {}) {
    return this.printerJobs.filter(
      (j) =>
        ['queued', 'dispatched'].includes(j.status) &&
        (!Array.isArray(outletIds) || outletIds.length === 0 || outletIds.includes(j.outlet_id))
    );
  }

  async markPrinterJobStatus({ orderNumber, status, lastError }) {
    const order = await this.getOrderByNumber(orderNumber);
    if (!order) return null;
    const job = this.printerJobs.find((j) => j.order_id === order.id);
    if (!job) return null;
    job.status = status;
    job.attempts += 1;
    job.last_error = lastError || null;
    return job;
  }

  async writeAuditLog(entry) { this.auditLogs.push(entry); }
  async listAuditLogs({ brandId = null } = {}) {
    return brandId ? this.auditLogs.filter((l) => l.brand_id === brandId) : this.auditLogs;
  }

  async checkDatabaseHealth() {
    return {
      configured: true,
      connected: true,
      mode: 'in-memory-test',
      latencyMs: 1,
      brandsCount: this.brands.filter((b) => !b.deleted_at).length,
      brandSlugs: this.brands.filter((b) => !b.deleted_at).map((b) => b.slug),
      error: null,
    };
  }
}

module.exports = { InMemoryPlatformRepository };
