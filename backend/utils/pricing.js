const { AppError } = require('./apiResponse');

const WEEKDAY_CODES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function getLocalClock(now, timezone = 'Asia/Kolkata') {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
      hour12: false,
    }).formatToParts(now);

    const get = (t) => parts.find((p) => p.type === t)?.value || '';
    const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
    const timeStr = `${get('hour')}:${get('minute')}:${get('second')}`;
    const weekday = get('weekday').slice(0, 3).toLowerCase();
    return { dateStr, timeStr, weekday };
  } catch {
    return {
      dateStr: now.toISOString().slice(0, 10),
      timeStr: now.toISOString().slice(11, 19),
      weekday: WEEKDAY_CODES[now.getUTCDay()],
    };
  }
}

/**
 * Evaluates Global Offer eligibility strictly on the server (independent of admin active outlet).
 */
function evaluateOfferEligibility({
  offer,
  brandId,
  outletId,
  resolvedItems,
  subtotalPaise,
  deliveryChargePaise,
  customerOrderCount = 0,
  redemptionCounts = { totalCount: 0, customerCount: 0 },
  timezone = 'Asia/Kolkata',
  now = new Date(),
}) {
  if (!offer) {
    return { eligible: false, discountPaise: 0, reason: 'Offer code not found.' };
  }
  if (offer.status !== 'active') {
    return { eligible: false, discountPaise: 0, reason: `Offer is ${offer.status}, not active.` };
  }

  const { dateStr, timeStr, weekday } = getLocalClock(now, timezone);
  if (offer.start_date && dateStr < String(offer.start_date)) {
    return { eligible: false, discountPaise: 0, reason: 'Offer has not started yet.' };
  }
  if (offer.end_date && dateStr > String(offer.end_date)) {
    return { eligible: false, discountPaise: 0, reason: 'Offer has expired.' };
  }
  if (offer.start_time && timeStr < String(offer.start_time)) {
    return { eligible: false, discountPaise: 0, reason: 'Offer is outside daily active hours.' };
  }
  if (offer.end_time && timeStr > String(offer.end_time)) {
    return { eligible: false, discountPaise: 0, reason: 'Offer is outside daily active hours.' };
  }
  if (Array.isArray(offer.days_of_week) && offer.days_of_week.length > 0) {
    if (!offer.days_of_week.includes(weekday)) {
      return { eligible: false, discountPaise: 0, reason: 'Offer is not valid today.' };
    }
  }

  // Brand targeting
  if (offer.brand_scope_mode !== 'all') {
    const targetedBrands = (offer.brand_targets || []).map((b) => b.brand_id);
    if (!targetedBrands.includes(brandId)) {
      return { eligible: false, discountPaise: 0, reason: 'Offer does not apply to this brand.' };
    }
  }

  // Outlet targeting & exclusions
  const outletTargets = offer.outlet_targets || [];
  const excluded = outletTargets.some((o) => o.outlet_id === outletId && o.target_mode === 'exclude');
  if (excluded) {
    return { eligible: false, discountPaise: 0, reason: 'Offer is excluded at this outlet.' };
  }
  if (offer.outlet_scope_mode === 'selected') {
    const included = outletTargets.some(
      (o) => o.outlet_id === outletId && o.target_mode === 'include'
    );
    if (!included) {
      return { eligible: false, discountPaise: 0, reason: 'Offer is not active at this outlet.' };
    }
  }

  // Usage limits & first-order rules
  if (offer.first_order_only && customerOrderCount > 0) {
    return { eligible: false, discountPaise: 0, reason: 'Offer valid only on your first order.' };
  }
  if (
    offer.max_redemptions_total !== null &&
    offer.max_redemptions_total !== undefined &&
    redemptionCounts.totalCount >= offer.max_redemptions_total
  ) {
    return { eligible: false, discountPaise: 0, reason: 'Offer total redemption limit reached.' };
  }
  if (
    offer.max_redemptions_per_customer !== null &&
    offer.max_redemptions_per_customer !== undefined &&
    redemptionCounts.customerCount >= offer.max_redemptions_per_customer
  ) {
    return {
      eligible: false,
      discountPaise: 0,
      reason: 'You have already reached the usage limit for this offer.',
    };
  }

  // Product / category scope
  let qualifyingSubtotalPaise = subtotalPaise;
  let qualifyingUnits = [];
  if (offer.product_scope_mode && offer.product_scope_mode !== 'all') {
    const targets = offer.product_targets || [];
    const targetCatIds = new Set(targets.map((t) => t.category_id).filter(Boolean));
    const targetProdIds = new Set(targets.map((t) => t.product_id).filter(Boolean));
    const matched = resolvedItems.filter((item) =>
      offer.product_scope_mode === 'categories'
        ? targetCatIds.has(item.categoryId)
        : targetProdIds.has(item.productId)
    );
    if (matched.length === 0) {
      return {
        eligible: false,
        discountPaise: 0,
        reason: 'None of the items in your cart qualify for this offer.',
      };
    }
    qualifyingSubtotalPaise = matched.reduce((sum, item) => sum + item.lineTotalPaise, 0);
    qualifyingUnits = matched;
  } else {
    qualifyingUnits = resolvedItems;
  }

  const minOrderPaise = Number(offer.min_order_paise || 0);
  if (subtotalPaise < minOrderPaise) {
    return {
      eligible: false,
      discountPaise: 0,
      reason: `Minimum order value is ₹${Math.round(minOrderPaise / 100)}.`,
    };
  }

  let rawDiscount = 0;
  if (offer.discount_kind === 'percentage') {
    rawDiscount = Math.round((qualifyingSubtotalPaise * Number(offer.percentage_value || 0)) / 100);
  } else if (offer.discount_kind === 'flat') {
    rawDiscount = Number(offer.flat_amount_paise || 0);
  } else if (offer.discount_kind === 'product_specific') {
    const totalMatchedQty = qualifyingUnits.reduce((sum, i) => sum + i.quantity, 0);
    rawDiscount = Number(offer.product_discount_paise || 0) * totalMatchedQty;
  } else if (offer.discount_kind === 'bogo') {
    const buyQty = Math.max(1, Number(offer.bogo_buy_qty || 1));
    const getQty = Math.max(1, Number(offer.bogo_get_qty || 1));
    const unitPrices = [];
    for (const item of qualifyingUnits) {
      for (let i = 0; i < item.quantity; i += 1) {
        unitPrices.push(item.unitPricePaise);
      }
    }
    unitPrices.sort((a, b) => a - b);
    const freeSlots = Math.floor(unitPrices.length / (buyQty + getQty)) * getQty;
    rawDiscount = unitPrices.slice(0, freeSlots).reduce((s, p) => s + p, 0);
    if (freeSlots === 0 && offer.flat_amount_paise === 0 && deliveryChargePaise > 0) {
      rawDiscount = deliveryChargePaise;
    }
  }

  const cap =
    offer.max_discount_cap_paise !== null && offer.max_discount_cap_paise !== undefined
      ? Number(offer.max_discount_cap_paise)
      : rawDiscount;
  const maxPossible = qualifyingSubtotalPaise + deliveryChargePaise;
  const discountPaise = Math.max(0, Math.min(rawDiscount, cap, maxPossible));

  return { eligible: true, discountPaise, reason: 'Offer applied.' };
}

/**
 * Authoritative server-side cart/order computation strictly from PostgreSQL catalog & availability.
 * Never trusts client-submitted prices, discounts, or subtotals.
 */
function computeAuthoritativeQuote({
  brand,
  outlet,
  menuData,
  requestedItems,
  offer = null,
  customerOrderCount = 0,
  redemptionCounts = { totalCount: 0, customerCount: 0 },
  applyLoyaltyReward = false,
  loyaltyEligible = false,
  fulfillmentType = 'delivery',
}) {
  if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
    throw new AppError(400, 'EMPTY_ITEMS', 'At least one item is required.');
  }

  const productsById = new Map();
  const productsByName = new Map();
  for (const p of menuData.products || []) {
    productsById.set(p.id, p);
    productsByName.set(String(p.name).trim().toLowerCase(), p);
  }

  const variantsByProduct = new Map();
  const variantsById = new Map();
  for (const v of menuData.variants || []) {
    variantsById.set(v.id, v);
    const arr = variantsByProduct.get(v.product_id) || [];
    arr.push(v);
    variantsByProduct.set(v.product_id, arr);
  }

  const availabilityByProduct = new Map();
  for (const a of menuData.availability || []) {
    availabilityByProduct.set(a.product_id, a);
  }

  const addonsById = new Map();
  const addonGroupById = new Map();
  for (const g of menuData.addonGroups || []) addonGroupById.set(g.id, g);
  for (const a of menuData.addons || []) addonsById.set(a.id, a);

  const unavailableProductIds = [];
  const resolvedItems = [];
  let subtotalPaise = 0;

  for (const reqItem of requestedItems) {
    const qty = Number(reqItem.quantity);
    if (!Number.isInteger(qty) || qty <= 0 || qty > 50) {
      throw new AppError(400, 'INVALID_QUANTITY', 'Item quantity must be between 1 and 50.');
    }

    const product = reqItem.productId
      ? productsById.get(reqItem.productId)
      : productsByName.get(String(reqItem.itemName || '').trim().toLowerCase());

    if (!product || product.brand_id !== brand.id) {
      throw new AppError(
        400,
        'UNKNOWN_PRODUCT',
        `Product does not belong to ${brand.short_name || brand.name}: ${
          reqItem.itemName || reqItem.productId
        }`
      );
    }

    const avail = availabilityByProduct.get(product.id);
    if (avail && (!avail.is_available || avail.manual_status === 'sold_out')) {
      unavailableProductIds.push(product.id);
    }

    const prodVariants = variantsByProduct.get(product.id) || [];
    let variant = null;
    if (reqItem.variantId) {
      variant = variantsById.get(reqItem.variantId);
      if (!variant || variant.product_id !== product.id) {
        throw new AppError(400, 'INVALID_VARIANT', `Invalid variant for product ${product.name}`);
      }
    } else if (reqItem.plateSize) {
      variant =
        prodVariants.find((v) => v.portion_key === reqItem.plateSize) ||
        prodVariants.find((v) => v.is_default) ||
        prodVariants[0];
    } else {
      variant = prodVariants.find((v) => v.is_default) || prodVariants[0];
    }

    if (!variant) {
      throw new AppError(400, 'MISSING_VARIANT', `No active price variant found for ${product.name}`);
    }

    // Check outlet-specific price override, otherwise catalog variant price
    const baseUnitPaise =
      avail && avail.price_override_paise !== null && avail.price_override_paise !== undefined
        ? Number(avail.price_override_paise)
        : Number(variant.price_paise);

    // Resolve add-ons strictly from PostgreSQL add-ons table
    const resolvedAddons = [];
    let addonsPerUnitPaise = 0;
    for (const addonId of reqItem.addonIds || []) {
      const addon = addonsById.get(addonId);
      if (!addon || addon.brand_id !== brand.id) {
        throw new AppError(400, 'INVALID_ADDON', `Invalid addon ${addonId} for ${product.name}`);
      }
      const grp = addonGroupById.get(addon.addon_group_id);
      const priceDelta = Number(addon.price_delta_paise || 0);
      addonsPerUnitPaise += priceDelta;
      resolvedAddons.push({
        addon_id: addon.id,
        addon_group_snapshot: grp ? grp.name : 'Add-on',
        addon_name_snapshot: addon.name,
        price_delta_paise: priceDelta,
        quantity: 1,
      });
    }

    const unitPricePaise = baseUnitPaise + addonsPerUnitPaise;
    const lineTotalPaise = unitPricePaise * qty;
    subtotalPaise += lineTotalPaise;

    resolvedItems.push({
      productId: product.id,
      categoryId: product.category_id,
      variantId: variant.id,
      skuSnapshot: product.sku,
      productNameSnapshot: product.name,
      portionSnapshot: variant.portion_key || 'full',
      variantLabelSnapshot: variant.label || variant.portion_key,
      isVegSnapshot: Boolean(product.is_veg),
      unitPricePaise,
      quantity: qty,
      lineTotalPaise,
      addons: resolvedAddons,
      selectedAddonsSnapshot: resolvedAddons.map((a) => ({
        addonId: a.addon_id,
        group: a.addon_group_snapshot,
        name: a.addon_name_snapshot,
        priceDeltaPaise: a.price_delta_paise,
      })),
      instructions: reqItem.instructions ? String(reqItem.instructions).trim().slice(0, 240) : null,
    });
  }

  if (unavailableProductIds.length > 0) {
    throw new AppError(409, 'ITEMS_SOLD_OUT', 'One or more items are sold out at this outlet.', {
      unavailableProductIds,
    });
  }

  // Delivery fee (takeaway = 0; delivery uses outlet threshold)
  const baseDeliveryFee = Number(outlet.base_delivery_fee_paise ?? 3500);
  const freeAbove =
    outlet.free_delivery_above_paise !== null && outlet.free_delivery_above_paise !== undefined
      ? Number(outlet.free_delivery_above_paise)
      : 49900;
  const deliveryChargePaise =
    fulfillmentType === 'takeaway' ? 0 : subtotalPaise >= freeAbove ? 0 : baseDeliveryFee;

  // Tax rate in basis points (e.g., 500 = 5%, 0 = 0%)
  const gstBps = Number(brand.gst_rate_bps ?? 0);
  const taxPaise = Math.round((subtotalPaise * gstBps) / 10000);

  // Loyalty reward (8 paid orders -> 9th free) or Global Offer discount
  let discountPaise = 0;
  let appliedOfferId = null;
  let offerResult = null;
  let isLoyaltyRewardOrder = false;

  if (applyLoyaltyReward) {
    if (!loyaltyEligible) {
      throw new AppError(
        400,
        'LOYALTY_NOT_ELIGIBLE',
        'Complete 8 paid orders to unlock your 9th free reward order.'
      );
    }
    isLoyaltyRewardOrder = true;
    discountPaise = subtotalPaise + deliveryChargePaise + taxPaise;
  } else if (offer) {
    offerResult = evaluateOfferEligibility({
      offer,
      brandId: brand.id,
      outletId: outlet.id,
      resolvedItems,
      subtotalPaise,
      deliveryChargePaise,
      customerOrderCount,
      redemptionCounts,
      timezone: outlet.timezone || 'Asia/Kolkata',
    });
    if (!offerResult.eligible) {
      throw new AppError(400, 'OFFER_INELIGIBLE', offerResult.reason);
    }
    discountPaise = offerResult.discountPaise;
    appliedOfferId = offer.id;
  }

  const totalPaise = Math.max(0, subtotalPaise + deliveryChargePaise + taxPaise - discountPaise);

  return {
    resolvedItems,
    subtotalPaise,
    deliveryChargePaise,
    taxPaise,
    discountPaise,
    totalPaise,
    appliedOfferId,
    isLoyaltyRewardOrder,
    gstRatePercent: gstBps / 100,
  };
}

/**
 * Legacy TBH synchronous compatibility helper preserved for reference/tests.
 */
function calculateOrderTotal(items, menuItems) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError(400, 'EMPTY_ITEMS', 'Items array is empty or invalid');
  }
  const catalog = menuItems || [];
  let subtotal = 0;
  for (const item of items) {
    const match = catalog.find((m) => m.name === item.itemName);
    if (!match) {
      throw new AppError(400, 'UNKNOWN_PRODUCT', `Item not found in menu: ${item.itemName}`);
    }
    const price = item.plateSize === 'half' ? match.halfPrice : match.fullPrice;
    if (price === undefined) {
      throw new AppError(400, 'INVALID_VARIANT', `Requested plate size unavailable for ${item.itemName}`);
    }
    subtotal += Number(price) * Number(item.quantity);
  }
  return { subtotal, gst: 0, total: subtotal };
}

module.exports = {
  evaluateOfferEligibility,
  computeAuthoritativeQuote,
  calculateOrderTotal,
};
