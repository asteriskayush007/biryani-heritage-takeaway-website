const path = require('path');
const fs = require('fs');
const vm = require('vm');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const { getSupabaseAdmin } = require('../config/supabase');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const ts = require(path.join(ROOT_DIR, 'node_modules', 'typescript'));

function loadModuleFromRoot(relPath, aliasRootRel) {
  const absPath = path.join(ROOT_DIR, relPath);
  const aliasRoot = aliasRootRel ? path.join(ROOT_DIR, aliasRootRel) : path.dirname(absPath);

  function loadRec(filePath) {
    const src = fs.readFileSync(filePath, 'utf8');
    const transpiled = ts.transpileModule(src, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText;

    const mod = { exports: {} };
    const customRequire = (spec) => {
      if (spec.startsWith('@/types')) return {};
      if (spec.startsWith('@/')) {
        const base = path.join(aliasRoot, spec.slice(2));
        for (const ext of ['.ts', '.js', '']) {
          if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) {
            return loadRec(base + ext);
          }
        }
        return {};
      }
      if (spec.startsWith('./') || spec.startsWith('../')) {
        const base = path.resolve(path.dirname(filePath), spec);
        for (const ext of ['.ts', '.js', '']) {
          if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) {
            return loadRec(base + ext);
          }
        }
      }
      return {};
    };

    vm.runInNewContext(transpiled, {
      module: mod,
      exports: mod.exports,
      require: customRequire,
      console,
      process,
      Date,
      Math,
      Object,
      Array,
      Number,
      String,
      Boolean,
    });
    return mod.exports;
  }

  return loadRec(absPath);
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function parsePrepMins(prepTime) {
  if (typeof prepTime === 'number' && prepTime > 0) return Math.round(prepTime);
  const match = String(prepTime || '').match(/\d+/);
  const num = match ? Number(match[0]) : 20;
  return num > 0 ? num : 20;
}

function normalizeNameKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function buildVariants({ halfPrice, fullPrice, price, originalPrice, pieces, portionLabel }) {
  const variants = [];
  if (typeof halfPrice === 'number' && halfPrice > 0 && typeof (fullPrice ?? price) === 'number') {
    const fullRupees = fullPrice ?? price;
    variants.push({
      portion_key: 'half',
      label: 'Half Plate',
      pieces_label: pieces || null,
      price_paise: Math.round(halfPrice * 100),
      original_price_paise: null,
      is_default: false,
      is_active: true,
    });
    variants.push({
      portion_key: 'full',
      label: portionLabel || 'Full Plate',
      pieces_label: pieces || null,
      price_paise: Math.round(fullRupees * 100),
      original_price_paise:
        typeof originalPrice === 'number' && originalPrice >= fullRupees
          ? Math.round(originalPrice * 100)
          : null,
      is_default: true,
      is_active: true,
    });
  } else if (typeof fullPrice === 'number' && fullPrice > 0) {
    variants.push({
      portion_key: 'full',
      label: portionLabel || 'Full Plate',
      pieces_label: pieces || null,
      price_paise: Math.round(fullPrice * 100),
      original_price_paise:
        typeof originalPrice === 'number' && originalPrice >= fullPrice
          ? Math.round(originalPrice * 100)
          : null,
      is_default: true,
      is_active: true,
    });
  } else {
    const singleRupees = typeof price === 'number' && price >= 0 ? price : halfPrice || 0;
    variants.push({
      portion_key: 'single',
      label: portionLabel || 'Regular',
      pieces_label: pieces || null,
      price_paise: Math.round(singleRupees * 100),
      original_price_paise:
        typeof originalPrice === 'number' && originalPrice >= singleRupees
          ? Math.round(originalPrice * 100)
          : null,
      is_default: true,
      is_active: true,
    });
  }
  return variants;
}

async function ensureCategoryMap(db, brandId, categoryDefs) {
  const rows = categoryDefs.map((cat, idx) => ({
    brand_id: brandId,
    slug: cat.slug,
    name: cat.name,
    image_url: cat.imageUrl || null,
    sort_order: cat.sortOrder ?? idx + 1,
    is_active: true,
    deleted_at: null,
  }));

  const { data, error } = await db
    .from('categories')
    .upsert(rows, { onConflict: 'brand_id,slug' })
    .select('*');
  if (error) throw new Error(`Upsert categories failed: ${error.message}`);

  const map = new Map();
  for (const row of data || []) {
    map.set(row.slug, row);
  }
  return map;
}

async function upsertOutlet(db, brandId, outletDef, serviceAreas = []) {
  const { data, error } = await db
    .from('outlets')
    .upsert(
      {
        brand_id: brandId,
        code: outletDef.code,
        name: outletDef.name,
        address_line: outletDef.address_line || '',
        zone: outletDef.zone || '',
        city: outletDef.city || 'Lucknow',
        pincode: outletDef.pincode || '226012',
        delivery_radius_km: outletDef.delivery_radius_km || 6.0,
        operational_status: 'open',
        supports_takeaway: outletDef.supports_takeaway ?? true,
        supports_delivery: outletDef.supports_delivery ?? true,
        base_delivery_fee_paise: outletDef.base_delivery_fee_paise ?? 3500,
        free_delivery_above_paise: outletDef.free_delivery_above_paise ?? 49900,
        is_active: true,
        deleted_at: null,
      },
      { onConflict: 'code' }
    )
    .select('*')
    .single();
  if (error) throw new Error(`Upsert outlet ${outletDef.code} failed: ${error.message}`);

  const hoursRows = Array.from({ length: 7 }, (_, day) => ({
    outlet_id: data.id,
    brand_id: brandId,
    day_of_week: day,
    open_time: '06:00:00',
    close_time: '23:30:00',
    is_closed: false,
  }));
  const { error: hrsErr } = await db
    .from('outlet_operating_hours')
    .upsert(hoursRows, { onConflict: 'outlet_id,day_of_week' });
  if (hrsErr) throw new Error(`Upsert operating hours failed (${outletDef.code}): ${hrsErr.message}`);

  if (serviceAreas.length > 0) {
    const { data: existingAreas } = await db
      .from('outlet_service_areas')
      .select('area_name')
      .eq('outlet_id', data.id);
    const existingSet = new Set((existingAreas || []).map((a) => a.area_name));
    const missing = serviceAreas
      .filter((a) => !existingSet.has(a.area_name))
      .map((a) => ({
        outlet_id: data.id,
        brand_id: brandId,
        area_name: a.area_name,
        pincode: a.pincode || '',
        delivery_fee_override_paise: a.delivery_fee_override_paise ?? null,
        min_order_paise: a.min_order_paise ?? 0,
        eta_min: a.eta_min ?? 25,
        eta_max: a.eta_max ?? 35,
        is_active: true,
      }));
    if (missing.length > 0) {
      const { error: areaErr } = await db.from('outlet_service_areas').insert(missing);
      if (areaErr) throw new Error(`Insert service areas failed: ${areaErr.message}`);
    }
  }

  return data;
}

async function upsertCatalogProducts(db, brandId, items) {
  const productRows = items.map((item) => ({
    brand_id: brandId,
    category_id: item.categoryId,
    sku: item.sku,
    name: item.name,
    description: item.description || '',
    is_veg: Boolean(item.isVeg),
    image_url: item.imageUrl || null,
    prep_time_mins: parsePrepMins(item.prepTimeMins),
    calories_label: item.caloriesLabel || null,
    heritage_story: item.heritageStory || null,
    ingredients: Array.isArray(item.ingredients) ? item.ingredients : [],
    is_bestseller: Boolean(item.isBestseller),
    is_chef_special: Boolean(item.isChefSpecial),
    is_spicy: Boolean(item.isSpicy),
    is_archived: false,
    deleted_at: null,
  }));

  const { data: savedProducts, error: prodErr } = await db
    .from('products')
    .upsert(productRows, { onConflict: 'brand_id,sku' })
    .select('*');
  if (prodErr) throw new Error(`Upsert products failed: ${prodErr.message}`);

  const bySku = new Map((savedProducts || []).map((p) => [p.sku, p]));

  const variantRows = [];
  for (const item of items) {
    const product = bySku.get(item.sku);
    if (!product) continue;
    for (const v of item.variants) {
      variantRows.push({
        product_id: product.id,
        brand_id: brandId,
        ...v,
      });
    }
  }

  if (variantRows.length > 0) {
    const { error: varErr } = await db
      .from('product_variants')
      .upsert(variantRows, { onConflict: 'product_id,portion_key' });
    if (varErr) throw new Error(`Upsert product variants failed: ${varErr.message}`);
  }

  return bySku;
}

async function ensureBaselineAvailability(db, brandId, outlets, productsMap) {
  const rows = [];
  for (const outlet of outlets) {
    for (const product of productsMap.values()) {
      rows.push({
        outlet_id: outlet.id,
        product_id: product.id,
        brand_id: brandId,
        is_available: true,
        manual_status: 'in_stock',
        auto_stock_status: 'healthy',
        reason: 'Catalog sync baseline',
      });
    }
  }

  // Batch in chunks of 500 and ignore duplicates so manual Sold Out states remain preserved
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const { error } = await db
      .from('outlet_product_availability')
      .upsert(chunk, { onConflict: 'outlet_id,product_id', ignoreDuplicates: true });
    if (error) throw new Error(`Baseline availability upsert failed: ${error.message}`);
  }
}

async function syncAddonGroups(db, brandId, groupSpecs, productGroupLinks) {
  const { data: existingGroups } = await db
    .from('addon_groups')
    .select('*')
    .eq('brand_id', brandId);
  const groupByName = new Map((existingGroups || []).map((g) => [g.name, g]));

  const ensuredGroupIds = new Map();
  for (const spec of groupSpecs) {
    let group = groupByName.get(spec.name);
    if (!group) {
      const { data: created, error } = await db
        .from('addon_groups')
        .insert({
          brand_id: brandId,
          name: spec.name,
          min_select: spec.minSelect ?? 0,
          max_select: spec.maxSelect ?? 3,
          is_required: Boolean(spec.isRequired),
        })
        .select('*')
        .single();
      if (error) throw new Error(`Insert addon_group ${spec.name} failed: ${error.message}`);
      group = created;
      groupByName.set(spec.name, group);
    }
    ensuredGroupIds.set(spec.key, group.id);

    const { data: existingAddons } = await db
      .from('addons')
      .select('name')
      .eq('addon_group_id', group.id);
    const addonNames = new Set((existingAddons || []).map((a) => a.name));

    const newAddons = spec.options
      .filter((opt) => !addonNames.has(opt.name))
      .map((opt) => ({
        addon_group_id: group.id,
        brand_id: brandId,
        name: opt.name,
        price_paise: Math.round((opt.price || 0) * 100),
        is_veg: opt.isVeg ?? true,
        is_active: true,
      }));
    if (newAddons.length > 0) {
      const { error: addErr } = await db.from('addons').insert(newAddons);
      if (addErr) throw new Error(`Insert addons failed (${spec.name}): ${addErr.message}`);
    }
  }

  const links = [];
  for (const link of productGroupLinks) {
    const groupId = ensuredGroupIds.get(link.groupKey);
    if (!groupId || !link.productId) continue;
    links.push({
      product_id: link.productId,
      addon_group_id: groupId,
      brand_id: brandId,
      sort_order: link.sortOrder ?? 0,
    });
  }

  if (links.length > 0) {
    const { error: linkErr } = await db
      .from('product_addon_groups')
      .upsert(links, { onConflict: 'product_id,addon_group_id' });
    if (linkErr) throw new Error(`Upsert product_addon_groups failed: ${linkErr.message}`);
  }
}

async function main() {
  const db = getSupabaseAdmin();

  const { data: brands, error: brandErr } = await db
    .from('brands')
    .select('*')
    .is('deleted_at', null);
  if (brandErr) throw new Error(`Failed loading brands: ${brandErr.message}`);

  const brandBySlug = new Map((brands || []).map((b) => [b.slug, b]));
  for (const slug of ['tbh', 'bawaal', 'crave-it']) {
    if (!brandBySlug.has(slug)) {
      throw new Error(`Brand '${slug}' missing in public.brands. Run prod_brands_seed.sql first.`);
    }
  }

  // Load verified source data from existing customer apps (read-only)
  const tbhCategoriesMod = loadModuleFromRoot('src/data/categories.ts', 'src');
  const tbhMenuMod = loadModuleFromRoot('src/data/menuData.ts', 'src');
  const tbhInfoMod = loadModuleFromRoot('src/data/restaurantInfo.ts', 'src');
  const tbhWebsiteMod = loadModuleFromRoot(
    'biryani-heritage-takeaway-website/src/data.js',
    'biryani-heritage-takeaway-website/src'
  );
  const bwlBrandMod = loadModuleFromRoot('BawaalFood4/src/data/brand.ts', 'BawaalFood4/src');
  const bwlMenuMod = loadModuleFromRoot('BawaalFood4/src/data/menu.ts', 'BawaalFood4/src');
  const crvCatMod = loadModuleFromRoot('CraveIt/src/data/categories.ts', 'CraveIt/src');
  const crvImagesMod = loadModuleFromRoot('CraveIt/src/data/images.ts', 'CraveIt/src');
  const crvDishesMod = loadModuleFromRoot('CraveIt/src/data/dishes.ts', 'CraveIt/src');
  const crvRestMod = loadModuleFromRoot('CraveIt/src/data/restaurants.ts', 'CraveIt/src');

  // -------------------------------------------------------------------------
  // 1. TBH — The Biryani Heritage
  // -------------------------------------------------------------------------
  const tbhBrand = brandBySlug.get('tbh');
  const tbhInfo = tbhInfoMod.restaurantInfo;
  const tbhOutlet = await upsertOutlet(
    db,
    tbhBrand.id,
    {
      code: 'TBH-LCKO-01',
      name: `${tbhInfo.name} — LDA Colony`,
      address_line: tbhInfo.address,
      zone: tbhInfo.area,
      city: tbhInfo.city,
      pincode: tbhInfo.pincode,
      supports_takeaway: true,
      supports_delivery: true,
    },
    (tbhInfoMod.deliveryZones || []).map((z) => ({
      area_name: z.name,
      pincode: tbhInfo.pincode,
      min_order_paise: Math.round((z.minOrder || 0) * 100),
      eta_min: 20,
      eta_max: 40,
    }))
  );

  const tbhCatDefs = (tbhCategoriesMod.categories || [])
    .filter((c) => !['all', 'veg', 'non-veg'].includes(c.id))
    .map((c, idx) => ({
      slug: slugify(c.name),
      name: c.name,
      imageUrl: c.image,
      sortOrder: idx + 1,
    }));
  tbhCatDefs.push({
    slug: 'fried',
    name: 'Fried',
    imageUrl: 'https://clinquant-shortbread-e4c92f.netlify.app/images/menu/tandoori_chicken.png',
    sortOrder: tbhCatDefs.length + 1,
  });
  const tbhCatMap = await ensureCategoryMap(db, tbhBrand.id, tbhCatDefs);

  const tbhCategoryAlias = {
    biryani: 'biryani',
    biryanis: 'biryani',
    kebabs: 'kebabs',
    curries: 'curries',
    'chicken gravy': 'curries',
    'mutton gravy': 'curries',
    tikkas: 'tikkas',
    grilled: 'tikkas',
    'rolls & breads': 'rolls-breads',
    rolls: 'rolls-breads',
    breads: 'rolls-breads',
    fried: 'fried',
    combos: 'combos',
    'combo meals': 'combos',
  };

  const tbhItems = [];
  const tbhSeenNames = new Set();

  for (const d of tbhMenuMod.allDishes || []) {
    const catSlug = tbhCategoryAlias[String(d.category || '').toLowerCase()] || 'biryani';
    const cat = tbhCatMap.get(catSlug);
    if (!cat) continue;
    tbhSeenNames.add(normalizeNameKey(d.name));
    tbhItems.push({
      categoryId: cat.id,
      sku: `TBH-${String(d.id).toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`,
      name: d.name,
      description: d.description || '',
      isVeg: Boolean(d.isVeg),
      imageUrl: d.image || null,
      prepTimeMins: d.prepTime,
      caloriesLabel: d.calories || null,
      heritageStory: d.heritageStory || null,
      ingredients: d.ingredients || [],
      isBestseller: Boolean(d.isBestseller),
      isChefSpecial: Boolean(d.isChefSpecial),
      isSpicy: Boolean(d.isSpicy),
      variants: buildVariants({
        halfPrice: d.halfPrice,
        fullPrice: d.fullPrice,
        price: d.price,
        pieces: d.pieces,
      }),
    });
  }

  for (const w of tbhWebsiteMod.menuItems || []) {
    const norm = normalizeNameKey(w.name);
    if (tbhSeenNames.has(norm)) continue;
    tbhSeenNames.add(norm);
    const catSlug = tbhCategoryAlias[String(w.category || '').toLowerCase()] || 'biryani';
    const cat = tbhCatMap.get(catSlug);
    if (!cat) continue;
    const isVegDish = /paratha|roti|paneer|veg/i.test(w.name) && !/chicken|mutton|fish/i.test(w.name);
    tbhItems.push({
      categoryId: cat.id,
      sku: `TBH-WEB-${w.id}`,
      name: w.name,
      description: w.desc || '',
      isVeg: isVegDish,
      imageUrl: w.image ? `https://clinquant-shortbread-e4c92f.netlify.app${w.image}` : null,
      prepTimeMins: 25,
      variants: buildVariants({
        halfPrice: w.halfPrice,
        fullPrice: w.fullPrice,
        originalPrice: w.originalPrice,
        pieces: w.pieces,
      }),
    });
  }

  const tbhSavedProducts = await upsertCatalogProducts(db, tbhBrand.id, tbhItems);
  await ensureBaselineAvailability(db, tbhBrand.id, [tbhOutlet], tbhSavedProducts);

  // -------------------------------------------------------------------------
  // 2. The Bawaal Food
  // -------------------------------------------------------------------------
  const bwlBrand = brandBySlug.get('bawaal');
  const bwlOutlet = await upsertOutlet(db, bwlBrand.id, {
    code: 'BWL-LCKO-01',
    name: `${bwlBrandMod.BRAND.name} — LDA Colony`,
    address_line: bwlBrandMod.BRAND.location.address,
    zone: 'Sector G, LDA Colony',
    city: bwlBrandMod.BRAND.location.city,
    pincode: bwlBrandMod.BRAND.location.postalCode,
    supports_takeaway: true,
    supports_delivery: true,
  });

  const bwlCatDefs = (bwlMenuMod.CATEGORIES || []).map((c, idx) => ({
    slug: slugify(c.name),
    name: c.name,
    imageUrl: c.image ? `https://bawaal-food4.vercel.app${c.image}` : null,
    sortOrder: idx + 1,
  }));
  bwlCatDefs.push({
    slug: 'combos',
    name: 'Combos',
    imageUrl: 'https://bawaal-food4.vercel.app/images/food/originals/paneer-roll.jpg',
    sortOrder: bwlCatDefs.length + 1,
  });
  const bwlCatMap = await ensureCategoryMap(db, bwlBrand.id, bwlCatDefs);

  const bwlItems = [];
  for (const item of bwlMenuMod.MENU_ITEMS || []) {
    const catSlug = slugify(item.category);
    const cat = bwlCatMap.get(catSlug);
    if (!cat) continue;
    bwlItems.push({
      categoryId: cat.id,
      sku: `BWL-${String(item.id).toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`,
      name: item.name,
      description: item.description || '',
      isVeg: Boolean(item.isVeg),
      imageUrl: item.image ? `https://bawaal-food4.vercel.app${item.image}` : null,
      prepTimeMins: 20,
      isBestseller: Boolean(item.featuredBadge),
      isSpicy: Boolean(item.isSpicy),
      variants: buildVariants({
        halfPrice: item.halfPrice,
        price: item.price,
        pieces: item.portion,
        portionLabel: item.portion || 'Regular',
      }),
    });
  }

  for (const combo of bwlMenuMod.COMBO_OFFERS || []) {
    const cat = bwlCatMap.get('combos');
    if (!cat) continue;
    bwlItems.push({
      categoryId: cat.id,
      sku: `BWL-COMBO-${String(combo.id).toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`,
      name: combo.title,
      description: `${combo.subtitle ? combo.subtitle + ' — ' : ''}${combo.description || ''}`,
      isVeg: Boolean(combo.isVeg),
      imageUrl: combo.image ? `https://bawaal-food4.vercel.app${combo.image}` : null,
      prepTimeMins: 25,
      isBestseller: true,
      variants: buildVariants({
        price: combo.price,
        originalPrice: combo.originalPrice,
        pieces: combo.serves,
        portionLabel: combo.serves || 'Combo',
      }),
    });
  }

  const bwlSavedProducts = await upsertCatalogProducts(db, bwlBrand.id, bwlItems);
  await ensureBaselineAvailability(db, bwlBrand.id, [bwlOutlet], bwlSavedProducts);

  // -------------------------------------------------------------------------
  // 3. Crave It
  // -------------------------------------------------------------------------
  const crvBrand = brandBySlug.get('crave-it');
  const crvOutlets = [];
  for (const r of crvRestMod.restaurants || []) {
    const code = `CRV-${String(r.id).toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`;
    const saved = await upsertOutlet(db, crvBrand.id, {
      code,
      name: r.name,
      address_line: 'Lucknow Partner Kitchen',
      zone: 'Lucknow',
      city: 'Lucknow',
      pincode: '226012',
      base_delivery_fee_paise: Math.round((r.fee || 0) * 100),
      supports_takeaway: true,
      supports_delivery: true,
    });
    crvOutlets.push(saved);
  }

  const crvCatDefs = (crvCatMod.categories || []).map((c, idx) => ({
    slug: slugify(c.key),
    name: c.label,
    imageUrl: c.photo ? crvImagesMod.photoUrl(c.photo, 400, 400) : null,
    sortOrder: idx + 1,
  }));
  const crvCatMap = await ensureCategoryMap(db, crvBrand.id, crvCatDefs);

  const crvItems = [];
  const crvCustomKeyBySku = new Map();
  for (const d of crvDishesMod.dishes || []) {
    const cat = crvCatMap.get(slugify(d.cat));
    if (!cat) continue;
    const sku = `CRV-${String(d.id).toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`;
    if (d.custom) {
      crvCustomKeyBySku.set(sku, d.custom);
    }
    crvItems.push({
      categoryId: cat.id,
      sku,
      name: d.name,
      description: d.desc || '',
      isVeg: Boolean(d.veg),
      imageUrl: d.photo ? crvImagesMod.photoUrl(d.photo, 600, 450) : null,
      prepTimeMins: 25,
      isBestseller: Boolean(d.bestseller),
      isSpicy: Boolean(d.spicy && d.spicy >= 2),
      variants: buildVariants({
        price: d.price,
        portionLabel: d.section || 'Regular',
      }),
    });
  }

  const crvSavedProducts = await upsertCatalogProducts(db, crvBrand.id, crvItems);
  await ensureBaselineAvailability(db, crvBrand.id, crvOutlets, crvSavedProducts);

  // Sync Crave It add-on groups from optionPresets
  const groupSpecs = [];
  const crvProductLinks = [];
  for (const [presetKey, groups] of Object.entries(crvDishesMod.optionPresets || {})) {
    for (let gIdx = 0; gIdx < groups.length; gIdx += 1) {
      const grp = groups[gIdx];
      const uniqueKey = `${presetKey}:${grp.id}`;
      groupSpecs.push({
        key: uniqueKey,
        name: `${presetKey.toUpperCase()} — ${grp.name}`,
        minSelect: grp.required ? 1 : 0,
        maxSelect: grp.type === 'single' ? 1 : grp.options.length,
        isRequired: Boolean(grp.required),
        options: grp.options.map((o) => ({
          name: o.name,
          price: o.price,
          isVeg: !/egg/i.test(o.name),
        })),
      });
    }
  }
  for (const [sku, presetKey] of crvCustomKeyBySku.entries()) {
    const product = crvSavedProducts.get(sku);
    const groups = (crvDishesMod.optionPresets || {})[presetKey] || [];
    groups.forEach((grp, idx) => {
      if (product) {
        crvProductLinks.push({
          productId: product.id,
          groupKey: `${presetKey}:${grp.id}`,
          sortOrder: idx,
        });
      }
    });
  }
  await syncAddonGroups(db, crvBrand.id, groupSpecs, crvProductLinks);

  console.log(
    JSON.stringify({
      success: true,
      synced: {
        tbh: {
          outlets: 1,
          categories: tbhCatMap.size,
          products: tbhSavedProducts.size,
        },
        bawaal: {
          outlets: 1,
          categories: bwlCatMap.size,
          products: bwlSavedProducts.size,
        },
        'crave-it': {
          outlets: crvOutlets.length,
          categories: crvCatMap.size,
          products: crvSavedProducts.size,
          addonGroups: groupSpecs.length,
        },
      },
    })
  );
}

main().catch((err) => {
  console.error('❌ Catalog sync failed:', err.message);
  process.exit(1);
});
