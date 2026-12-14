const { z } = require('zod');

// --- Legacy TBH Middleware (Preserved cleanly for /api/orders/* compatibility) ---
const validateCreateOrder = (req, res, next) => {
  const { items } = req.body || {};

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      success: false,
      error: 'Invalid or missing order items.',
    });
  }

  const errors = [];
  items.forEach((item, index) => {
    if (!item.itemName && !item.productId) {
      errors.push(`Item ${index + 1}: itemName or productId is required`);
    }
    if (!item.quantity || item.quantity < 1) {
      errors.push(`Item ${index + 1}: quantity must be >= 1`);
    }
  });

  if (errors.length > 0) {
    return res.status(400).json({ success: false, errors });
  }
  return next();
};

const validateVerifyPayment = (req, res, next) => {
  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    customerName,
    phone,
    takeawayTime,
    items,
  } = req.body || {};

  const errors = [];
  if (!razorpay_order_id) errors.push('razorpay_order_id is required');
  if (!razorpay_payment_id) errors.push('razorpay_payment_id is required');
  if (!razorpay_signature) errors.push('razorpay_signature is required');
  if (!customerName || String(customerName).trim().length === 0) {
    errors.push('Customer name is required');
  }
  if (!phone || String(phone).trim().length < 10) {
    errors.push('Valid phone number is required (min 10 digits)');
  }
  if (!takeawayTime) errors.push('Takeaway time is required');
  if (!items || !Array.isArray(items) || items.length === 0) {
    errors.push('At least one order item is required');
  }

  if (errors.length > 0) {
    return res.status(400).json({ success: false, errors });
  }
  return next();
};

// --- V1 Zod Schemas ---
// PostgreSQL accepts any 8-4-4-4-12 hex UUID (including deterministic seed IDs),
// whereas Zod v4's built-in `.uuid()` enforces RFC-4122 version/variant nibble bits.
const PG_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pgUuidSchema = z.string().regex(PG_UUID_REGEX, 'Invalid UUID format');

const orderItemInputSchema = z.object({
  productId: pgUuidSchema.optional(),
  itemName: z.string().min(1).optional(),
  variantId: pgUuidSchema.optional(),
  plateSize: z.enum(['half', 'full', 'single']).optional(),
  quantity: z.number().int().min(1).max(50),
  addonIds: z.array(pgUuidSchema).optional().default([]),
  instructions: z.string().max(240).optional(),
});

const cartQuoteSchema = z.object({
  brandSlug: z.string().min(1).optional(),
  brandId: pgUuidSchema.optional(),
  outletId: z.string().min(1),
  fulfillmentType: z.enum(['takeaway', 'delivery']).optional().default('delivery'),
  couponCode: z.string().trim().max(40).nullable().optional(),
  applyLoyaltyReward: z.boolean().optional().default(false),
  items: z.array(orderItemInputSchema).min(1),
});

const createV1OrderSchema = cartQuoteSchema.extend({
  idempotencyKey: z.string().min(6).max(120),
  paymentMethod: z.enum(['razorpay', 'cod']),
  customerName: z.string().trim().min(1).max(120),
  customerPhone: z.string().trim().min(10).max(20),
  customerEmail: z.string().email().or(z.literal('')).optional(),
  takeawaySlot: z.string().max(40).optional(),
  deliveryAddress: z.record(z.string(), z.unknown()).optional(),
  deliveryInstruction: z.string().max(300).optional(),
});

const verifyRazorpayV1Schema = z.object({
  orderId: pgUuidSchema.optional(),
  orderNumber: z.string().min(3).optional(),
  razorpay_order_id: z.string().min(5),
  razorpay_payment_id: z.string().min(5),
  razorpay_signature: z.string().min(10),
});

const orderTransitionSchema = z.object({
  nextStatus: z.enum([
    'confirmed',
    'preparing',
    'ready',
    'out_for_delivery',
    'delivered',
    'cancelled',
  ]),
  note: z.string().max(300).optional(),
});

const soldOutToggleSchema = z.object({
  productId: pgUuidSchema,
  isAvailable: z.boolean(),
  manualStatus: z.enum(['in_stock', 'low_stock', 'sold_out']),
  reason: z.string().max(240).optional().default(''),
});

const categoryCreateSchema = z.object({
  brandSlug: z.string().min(1).optional(),
  brandId: pgUuidSchema.optional(),
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric/hyphen'),
  sortOrder: z.number().int().min(0).max(9999).optional().default(0),
  imageUrl: z.string().url().or(z.literal('')).nullable().optional(),
  isActive: z.boolean().optional().default(true),
});

const categoryUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/).optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  imageUrl: z.string().url().or(z.literal('')).nullable().optional(),
  isActive: z.boolean().optional(),
});

const productVariantInputSchema = z.object({
  portionKey: z.enum(['half', 'full', 'single']),
  label: z.string().trim().min(1).max(60),
  pricePaise: z.number().int().min(0),
  originalPricePaise: z.number().int().min(0).nullable().optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

const productCreateSchema = z.object({
  brandSlug: z.string().min(1).optional(),
  brandId: pgUuidSchema.optional(),
  categoryId: pgUuidSchema,
  sku: z.string().trim().min(2).max(60),
  name: z.string().trim().min(2).max(160),
  description: z.string().max(1000).optional().default(''),
  isVeg: z.boolean().optional().default(true),
  imageUrl: z.string().url().or(z.literal('')).nullable().optional(),
  prepTimeMins: z.number().int().min(1).max(180).optional().default(20),
  isBestseller: z.boolean().optional().default(false),
  isChefSpecial: z.boolean().optional().default(false),
  isSpicy: z.boolean().optional().default(false),
  variants: z.array(productVariantInputSchema).min(1),
  addonGroupIds: z.array(pgUuidSchema).optional().default([]),
});

const productUpdateSchema = z.object({
  categoryId: pgUuidSchema.optional(),
  sku: z.string().trim().min(2).max(60).optional(),
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().max(1000).optional(),
  isVeg: z.boolean().optional(),
  imageUrl: z.string().url().or(z.literal('')).nullable().optional(),
  prepTimeMins: z.number().int().min(1).max(180).optional(),
  isBestseller: z.boolean().optional(),
  isChefSpecial: z.boolean().optional(),
  isSpicy: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  variants: z.array(productVariantInputSchema).optional(),
  addonGroupIds: z.array(pgUuidSchema).optional(),
});

const variantPatchSchema = z.object({
  label: z.string().trim().min(1).max(60).optional(),
  pricePaise: z.number().int().min(0).optional(),
  originalPricePaise: z.number().int().min(0).nullable().optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

const addonGroupCreateSchema = z.object({
  brandSlug: z.string().min(1).optional(),
  brandId: pgUuidSchema.optional(),
  name: z.string().trim().min(2).max(100),
  minSelect: z.number().int().min(0).max(10).optional().default(0),
  maxSelect: z.number().int().min(1).max(20).optional().default(3),
  isRequired: z.boolean().optional().default(false),
});

const addonCreateSchema = z.object({
  brandSlug: z.string().min(1).optional(),
  brandId: pgUuidSchema.optional(),
  addonGroupId: pgUuidSchema,
  name: z.string().trim().min(1).max(100),
  pricePaise: z.number().int().min(0),
  isVeg: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
});

const addonPatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  pricePaise: z.number().int().min(0).optional(),
  isVeg: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

const inventoryItemCreateSchema = z.object({
  sku: z.string().trim().min(2).max(60),
  name: z.string().trim().min(2).max(160),
  unit: z.string().trim().min(1).max(24).optional().default('kg'),
  currentQty: z.number().min(0),
  reorderThreshold: z.number().min(0).optional().default(5),
});

const inventoryItemPatchSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  unit: z.string().trim().min(1).max(24).optional(),
  currentQty: z.number().min(0).optional(),
  reorderThreshold: z.number().min(0).optional(),
  restocked: z.boolean().optional(),
});

const reorderCreateSchema = z.object({
  inventoryItemId: pgUuidSchema,
  requestedQty: z.number().positive(),
  notes: z.string().max(300).optional().default(''),
});

const offerUpsertSchema = z.object({
  internalCode: z.string().trim().min(3).max(32),
  name: z.string().trim().min(3).max(140),
  description: z.string().max(500).optional().default(''),
  offerType: z.enum(['promo_code', 'flash_deal', 'combo_bogo', 'loyalty_milestone', 'brand_campaign']),
  status: z.enum(['active', 'scheduled', 'paused', 'expired', 'draft', 'archived']).optional().default('draft'),
  brandScopeMode: z.enum(['all', 'specific']),
  outletScopeMode: z.enum(['all_of_selected_brands', 'selected']),
  productScopeMode: z.enum(['all', 'categories', 'products']),
  discountKind: z.enum(['percentage', 'flat', 'bogo', 'product_specific']),
  percentageValue: z.number().min(0).max(100).nullable().optional(),
  flatAmountPaise: z.number().int().min(0).nullable().optional(),
  productDiscountPaise: z.number().int().min(0).nullable().optional(),
  bogoBuyQty: z.number().int().min(1).nullable().optional(),
  bogoGetQty: z.number().int().min(1).nullable().optional(),
  minOrderPaise: z.number().int().min(0).optional().default(0),
  maxDiscountCapPaise: z.number().int().min(0).nullable().optional(),
  maxTotalRedemptions: z.number().int().min(1).nullable().optional(),
  maxRedemptionsPerUser: z.number().int().min(1).nullable().optional(),
  allowStacking: z.boolean().optional().default(false),
  stackingGroup: z.string().max(60).nullable().optional(),
  startDate: z.string().min(8),
  endDate: z.string().min(8),
  startTime: z.string().nullable().optional(),
  endTime: z.string().nullable().optional(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).optional().default([0, 1, 2, 3, 4, 5, 6]),
  brandIds: z.array(pgUuidSchema).optional().default([]),
  outletTargets: z
    .array(
      z.object({
        outletId: pgUuidSchema,
        brandId: pgUuidSchema,
        targetMode: z.enum(['include', 'exclude']).optional().default('include'),
      })
    )
    .optional()
    .default([]),
  productTargets: z
    .array(
      z.object({
        brandId: pgUuidSchema,
        categoryId: pgUuidSchema.nullable().optional(),
        productId: pgUuidSchema.nullable().optional(),
        targetMode: z.enum(['include', 'exclude']).optional().default('include'),
      })
    )
    .optional()
    .default([]),
});

const offerStatusPatchSchema = z.object({
  status: z.enum(['active', 'scheduled', 'paused', 'expired', 'draft', 'archived']),
});

const staffCreateSchema = z.object({
  brandSlug: z.string().min(1).optional(),
  brandId: pgUuidSchema.optional(),
  outletId: pgUuidSchema,
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(20).optional().default(''),
  designation: z.string().trim().min(2).max(80),
  shiftLabel: z.string().trim().min(1).max(60).optional().default('Day Shift'),
  isActive: z.boolean().optional().default(true),
});

const staffPatchSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(20).optional(),
  designation: z.string().trim().min(2).max(80).optional(),
  shiftLabel: z.string().trim().min(1).max(60).optional(),
  isActive: z.boolean().optional(),
});

const outletSettingsPatchSchema = z.object({
  operationalStatus: z.enum(['open', 'paused', 'maintenance', 'closed']).optional(),
  supportsTakeaway: z.boolean().optional(),
  supportsDelivery: z.boolean().optional(),
  baseDeliveryFeePaise: z.number().int().min(0).optional(),
  freeDeliveryAbovePaise: z.number().int().min(0).nullable().optional(),
  deliveryRadiusKm: z.number().positive().max(50).optional(),
});

const outletCreateSchema = z.object({
  brandSlug: z.string().min(1).optional(),
  brandId: pgUuidSchema.optional(),
  code: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[A-Z0-9-]+$/, 'Outlet code must use uppercase letters, digits, or hyphens'),
  name: z.string().trim().min(2).max(120),
  addressLine: z.string().trim().max(240).optional().default(''),
  zone: z.string().trim().max(120).optional().default(''),
  city: z.string().trim().min(2).max(80).optional().default('Lucknow'),
  pincode: z.string().trim().max(12).optional().default('226012'),
  deliveryRadiusKm: z.number().positive().max(50).optional().default(6),
  supportsTakeaway: z.boolean().optional().default(true),
  supportsDelivery: z.boolean().optional().default(true),
});

module.exports = {
  pgUuidSchema,
  validateCreateOrder,
  validateVerifyPayment,
  cartQuoteSchema,
  createV1OrderSchema,
  verifyRazorpayV1Schema,
  orderTransitionSchema,
  soldOutToggleSchema,
  categoryCreateSchema,
  categoryUpdateSchema,
  productCreateSchema,
  productUpdateSchema,
  variantPatchSchema,
  addonGroupCreateSchema,
  addonCreateSchema,
  addonPatchSchema,
  inventoryItemCreateSchema,
  inventoryItemPatchSchema,
  reorderCreateSchema,
  offerUpsertSchema,
  offerStatusPatchSchema,
  staffCreateSchema,
  staffPatchSchema,
  outletSettingsPatchSchema,
  outletCreateSchema,
};
