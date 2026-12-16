const crypto = require('crypto');
const { getEnvConfig, normalizeOrigin } = require('../config/env');
const { AppError, asyncHandler } = require('../utils/apiResponse');
const { verifyRazorpayPaymentSignature } = require('../utils/crypto');
const { createGatewayOrder, createRazorpayClient } = require('../services/razorpayService');

function assertLegacyTbhOrigin(req) {
  const rawOrigin = req.headers.origin;
  if (!rawOrigin) return;
  const cfg = getEnvConfig();
  const normalized = normalizeOrigin(rawOrigin);
  const pinnedBrand = normalized ? cfg.originBrandMap[normalized] : null;
  if (pinnedBrand && pinnedBrand !== 'tbh') {
    throw new AppError(
      403,
      'FORBIDDEN_CROSS_BRAND_ORIGIN',
      `Origin "${normalized}" is restricted to brand "${pinnedBrand}" and cannot access TBH legacy routes.`
    );
  }
}

/**
 * Legacy TBH Express controller compatibility bridge (/api/orders/*),
 * backed strictly by Supabase PostgreSQL (zero MongoDB calls).
 */
function createLegacyOrderController({
  repository,
  orderService,
  razorpayFactory = createRazorpayClient,
}) {
  async function resolveDefaultTbhContext() {
    const brand = await repository.getBrandBySlugOrId('tbh');
    if (!brand) {
      throw new AppError(500, 'TBH_BRAND_MISSING', 'TBH brand is not seeded in PostgreSQL.');
    }
    const cfg = getEnvConfig();
    let outlet = await repository.getOutletByIdOrCode(cfg.defaultTbhOutletCode);
    if (!outlet || outlet.brand_id !== brand.id) {
      const outlets = await repository.listOutlets({ brandId: brand.id });
      outlet = outlets[0] || null;
    }
    if (!outlet) {
      throw new AppError(500, 'TBH_OUTLET_MISSING', 'No active TBH outlet found in PostgreSQL.');
    }
    return { brand, outlet };
  }

  // POST /api/orders/create (legacy Checkout.jsx Step 1)
  const createOrder = asyncHandler(async (req, res) => {
    assertLegacyTbhOrigin(req);
    const { items, couponCode = null, outletId = null } = req.body;
    const { brand, outlet: defaultOutlet } = await resolveDefaultTbhContext();
    let outlet = defaultOutlet;
    if (outletId) {
      const requested = await repository.getOutletByIdOrCode(outletId);
      if (!requested || requested.brand_id !== brand.id) {
        throw new AppError(403, 'BRAND_OUTLET_MISMATCH', 'Outlet does not belong to TBH.');
      }
      outlet = requested;
    }

    const quote = await orderService.quoteCart({
      brand,
      outlet,
      items,
      couponCode,
      fulfillmentType: 'takeaway',
    });

    const rzp = razorpayFactory('tbh');
    const razorpayOrder = await createGatewayOrder(rzp.client, {
      amount: quote.totalPaise,
      currency: 'INR',
      receipt: `receipt_${Date.now()}`,
    });

    return res.status(201).json({
      success: true,
      quote,
      order: {
        id: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
      },
    });
  });

  // POST /api/orders/verify (legacy Checkout.jsx Step 4)
  const verifyPayment = asyncHandler(async (req, res) => {
    assertLegacyTbhOrigin(req);
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      customerName,
      phone,
      email,
      takeawayTime,
      note,
      items,
      couponCode = null,
      outletId = null,
    } = req.body;

    const { brand, outlet: defaultOutlet } = await resolveDefaultTbhContext();
    let outlet = defaultOutlet;
    if (outletId) {
      const requested = await repository.getOutletByIdOrCode(outletId);
      if (!requested || requested.brand_id !== brand.id) {
        throw new AppError(403, 'BRAND_OUTLET_MISMATCH', 'Outlet does not belong to TBH.');
      }
      outlet = requested;
    }
    const rzp = razorpayFactory('tbh');

    // Idempotent duplicate callback handling
    const dupTx = await repository.findPaymentByProviderPaymentId(razorpay_payment_id);
    if (dupTx && dupTx.status === 'paid') {
      const existingOrder = await repository.getOrderById(dupTx.order_id);
      if (existingOrder) {
        return res.status(200).json({
          success: true,
          orderId: existingOrder.order_number,
          orderToken: existingOrder.order_token,
          message: 'Payment already verified.',
        });
      }
    }

    const signatureValid = verifyRazorpayPaymentSignature({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
      keySecret: rzp.keySecret,
    });

    if (!signatureValid) {
      return res.status(400).json({
        success: false,
        error: 'Payment verification failed. Invalid signature.',
      });
    }

    // Server-authoritative catalog prices (fixes legacy untrusted item.price persistence!)
    const quote = await orderService.quoteCart({
      brand,
      outlet,
      items,
      couponCode,
      fulfillmentType: 'takeaway',
    });

    const customer = await repository.getOrCreateCustomerByPhone({
      phone: String(phone).trim(),
      fullName: String(customerName).trim(),
      email: email ? String(email).trim() : '',
    });

    const orderNumber = await repository.generateBrandOrderNumber(brand);
    const order = await repository.createOrderWithSnapshots({
      orderPayload: {
        order_number: orderNumber,
        order_token: crypto.randomUUID(),
        brand_id: brand.id,
        outlet_id: outlet.id,
        customer_id: customer.id,
        address_snapshot: {
          recipientName: String(customerName).trim(),
          recipientPhone: String(phone).trim(),
          recipientEmail: email ? String(email).trim() : '',
          addressLine: outlet.address_line || 'Power House Chauraha, LDA Colony, Lucknow',
        },
        fulfillment_type: 'takeaway',
        takeaway_slot: takeawayTime,
        delivery_instruction: note ? String(note).trim() : '',
        subtotal_paise: quote.subtotalPaise,
        delivery_charge_paise: 0,
        tax_paise: quote.taxPaise,
        discount_paise: quote.discountPaise || 0,
        total_paise: quote.totalPaise,
        applied_offer_id: quote.appliedOfferId || null,
        payment_method: 'upi_online',
        payment_status: 'paid',
        status: 'confirmed',
        idempotency_key: `rzp-pay-${razorpay_payment_id}`,
      },
      itemsPayload: quote.resolvedItems.map((line) => ({
        product_id: line.productId,
        variant_id: line.variantId,
        product_name_snapshot: line.productNameSnapshot,
        portion_snapshot: line.portionSnapshot,
        unit_price_paise: line.unitPricePaise,
        quantity: line.quantity,
        line_total_paise: line.lineTotalPaise,
        selected_addons_snapshot: line.selectedAddonsSnapshot,
        addons: line.addons,
      })),
      offerRedemptionPayload: quote.appliedOfferId
        ? {
            offer_id: quote.appliedOfferId,
            customer_id: customer.id,
            discount_applied_paise: quote.discountPaise,
          }
        : null,
      initialStatusNote: `Razorpay payment ${razorpay_payment_id} verified`,
    });

    await repository.upsertPaymentTransaction({
      order_id: order.id,
      brand_id: brand.id,
      outlet_id: outlet.id,
      provider: 'razorpay',
      provider_order_id: razorpay_order_id,
      provider_payment_id: razorpay_payment_id,
      amount_paise: quote.totalPaise,
      currency: 'INR',
      status: 'paid',
      signature_verified: true,
    });

    await orderService.dispatchApprovedOrderEffects(order, brand);

    return res.status(200).json({
      success: true,
      orderId: order.order_number,
      orderToken: order.order_token,
      message: 'Payment verified and order placed successfully!',
    });
  });

  // GET /api/orders/unprinted
  const getUnprintedOrders = asyncHandler(async (req, res) => {
    const jobs = await repository.listUnprintedJobs({
      outletIds: req.printerOutletIds,
    });
    const orders = jobs.map((j) => j.payload_snapshot);
    return res.status(200).json({
      success: true,
      count: orders.length,
      orders,
    });
  });

  // POST /api/orders/mark-printed
  const markOrderPrinted = asyncHandler(async (req, res) => {
    const { orderId } = req.body || {};
    if (!orderId) {
      return res.status(400).json({ success: false, error: 'orderId is required' });
    }
    const updated = await repository.markPrinterJobStatus({
      orderNumber: orderId,
      status: 'printed',
    });
    if (!updated) {
      return res.status(404).json({ success: false, error: `Order ${orderId} not found` });
    }
    return res.status(200).json({
      success: true,
      message: `Order ${orderId} marked as printed`,
    });
  });

  // POST /api/orders/my-orders
  const getOrdersByIds = asyncHandler(async (req, res) => {
    const { orderTokens } = req.body || {};
    if (!Array.isArray(orderTokens) || orderTokens.length === 0) {
      return res.status(200).json({ success: true, orders: [] });
    }
    const rows = await repository.getOrdersByTokenPairs(orderTokens);

    // Explicitly map safe receipt fields (never leaks order_token or Razorpay signatures!)
    const safeOrders = rows.map((row) => ({
      orderId: row.order_number,
      customerName: row.address_snapshot?.recipientName || '',
      phone: row.address_snapshot?.recipientPhone || '',
      takeawayTime: row.takeaway_slot || '',
      note: row.delivery_instruction || '',
      items: (row.order_items || []).map((it) => ({
        itemName: it.product_name_snapshot,
        quantity: it.quantity,
        price: Math.round(Number(it.unit_price_paise || 0) / 100),
        plateSize: it.portion_snapshot || 'full',
      })),
      subtotal: Math.round(Number(row.subtotal_paise || 0) / 100),
      gst: Math.round(Number(row.tax_paise || 0) / 100),
      total: Math.round(Number(row.total_paise || 0) / 100),
      status: row.status,
      paymentStatus: row.payment_status,
      createdAt: row.placed_at,
    }));

    return res.status(200).json({ success: true, orders: safeOrders });
  });

  return {
    createOrder,
    verifyPayment,
    getUnprintedOrders,
    markOrderPrinted,
    getOrdersByIds,
  };
}

module.exports = { createLegacyOrderController };
