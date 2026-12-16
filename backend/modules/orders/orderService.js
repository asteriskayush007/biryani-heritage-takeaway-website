const crypto = require('crypto');
const { AppError } = require('../../utils/apiResponse');
const { computeAuthoritativeQuote } = require('../../utils/pricing');
const { createGatewayOrder, createRazorpayClient } = require('../../services/razorpayService');
const { emitPrintJobToOutlet } = require('../../services/socketService');
const { sendReceiptEmails } = require('../../services/emailService');
const {
  STATUS_TO_NOTIFICATION_EVENT,
  TwilioMessagingService,
} = require('../../services/twilioService');

const ALLOWED_ORDER_TRANSITIONS = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['out_for_delivery', 'delivered'],
  out_for_delivery: ['delivered'],
  delivered: [],
  cancelled: [],
};

function isValidOrderTransition(fromStatus, toStatus) {
  return (ALLOWED_ORDER_TRANSITIONS[fromStatus] || []).includes(toStatus);
}

/**
 * Sanitizes order records for customer consumption (never leaks gateway secrets/signatures or internal admin metadata).
 */
function sanitizeOrderForCustomer(order) {
  if (!order) return null;
  const { order_token: _tok, ...safeOrder } = order;
  return safeOrder;
}

function buildPrinterPayload({ order, brand }) {
  const addr = order.address_snapshot || {};
  return {
    orderId: order.order_number,
    orderUuid: order.id,
    brandId: order.brand_id,
    brandSlug: brand?.slug || 'tbh',
    brandName: (brand?.name || 'The Biryani Heritage').toUpperCase(),
    outletId: order.outlet_id,
    customerName: addr.recipientName || addr.name || 'Customer',
    phone: addr.recipientPhone || addr.phone || '',
    fulfillmentType: order.fulfillment_type || 'delivery',
    takeawayTime:
      order.takeaway_slot || addr.addressLine || addr.address_line || 'ASAP',
    note: order.delivery_instruction || '',
    items: (order.order_items || []).map((item) => ({
      itemName: item.product_name_snapshot,
      quantity: item.quantity,
      price: Math.round(Number(item.unit_price_paise || 0) / 100),
      plateSize: item.portion_snapshot || 'full',
    })),
    subtotal: Math.round(Number(order.subtotal_paise || 0) / 100),
    gst: Math.round(Number(order.tax_paise || 0) / 100),
    discount: Math.round(Number(order.discount_paise || 0) / 100),
    total: Math.round(Number(order.total_paise || 0) / 100),
    paymentMethod: order.payment_method,
    paymentStatus: order.payment_status,
    createdAt: order.placed_at,
  };
}

class OrderService {
  constructor({
    repository,
    razorpayFactory = createRazorpayClient,
    emailSender = sendReceiptEmails,
    messagingService = new TwilioMessagingService(),
    getIo = () => null,
  }) {
    this.repository = repository;
    this.razorpayFactory = razorpayFactory;
    this.emailSender = emailSender;
    this.messagingService = messagingService;
    this.getIo = getIo;
  }

  async quoteCart({
    brand,
    outlet,
    items,
    couponCode = null,
    applyLoyaltyReward = false,
    customerId = null,
    fulfillmentType = 'delivery',
  }) {
    const menuData = await this.repository.getBrandMenuHydrated(brand.id, outlet.id);

    let offer = null;
    let redemptionCounts = { totalCount: 0, customerCount: 0 };
    let customerOrderCount = 0;
    let loyaltyEligible = false;

    if (customerId) {
      const loyalty = await this.repository.getLoyaltySummary(customerId);
      loyaltyEligible = loyalty.isNinthOrderFree;
      customerOrderCount = await this.repository.countCustomerCompletedOrders(customerId);
    }

    if (couponCode) {
      offer = await this.repository.getOfferByCodeOrId(couponCode);
      if (!offer) {
        throw new AppError(400, 'INVALID_COUPON', `Coupon code "${couponCode}" was not found.`);
      }
      redemptionCounts = await this.repository.countOfferRedemptions(offer.id, customerId);
    }

    return computeAuthoritativeQuote({
      brand,
      outlet,
      menuData,
      requestedItems: items,
      offer,
      customerOrderCount,
      redemptionCounts,
      applyLoyaltyReward,
      loyaltyEligible,
      fulfillmentType,
    });
  }

  async createVerifiedOrder({
    brand,
    outlet,
    customer,
    input,
    allowGuest = false,
  }) {
    if (!customer && !allowGuest) {
      throw new AppError(401, 'CUSTOMER_REQUIRED', 'Authenticated customer session is required.');
    }

    // 1. Idempotency check (prevents duplicate order & duplicate Razorpay creation)
    const existing = await this.repository.findOrderByIdempotencyKey(input.idempotencyKey);
    if (existing) {
      if (customer && existing.customer_id !== customer.id) {
        throw new AppError(403, 'IDEMPOTENCY_CONFLICT', 'Idempotency key belongs to another customer.');
      }
      const existingTx = await this.repository.findPaymentByProviderOrderId(existing.provider_order_id).catch(() => null);
      return {
        duplicate: true,
        order: existing,
        paymentTx: existingTx,
      };
    }

    // Resolve/ensure customer record for guest takeaway if enabled (legacy TBH flow)
    const effectiveCustomer =
      customer ||
      (await this.repository.getOrCreateCustomerByPhone({
        phone: input.customerPhone,
        fullName: input.customerName,
        email: input.customerEmail || '',
      }));

    // 2. Server-authoritative catalog pricing, availability, offers & 8+1 loyalty
    const quote = await this.quoteCart({
      brand,
      outlet,
      items: input.items,
      couponCode: input.couponCode || null,
      applyLoyaltyReward: Boolean(input.applyLoyaltyReward),
      customerId: effectiveCustomer.id,
      fulfillmentType: input.fulfillmentType || 'delivery',
    });

    const orderNumber = await this.repository.generateBrandOrderNumber(brand);
    const isZeroPayReward = quote.totalPaise === 0;
    const isCod = input.paymentMethod === 'cod';
    const paymentMethodDb =
      input.paymentMethod === 'razorpay' ? 'upi_online' : 'cod';

    const initialStatus = isCod || isZeroPayReward ? 'confirmed' : 'pending';
    const initialPaymentStatus = isZeroPayReward ? 'paid' : 'pending';

    const addressSnapshot = {
      ...(input.deliveryAddress || {}),
      recipientName: input.customerName,
      recipientPhone: input.customerPhone,
      recipientEmail: input.customerEmail || '',
    };

    const itemsPayload = quote.resolvedItems.map((line) => ({
      product_id: line.productId,
      variant_id: line.variantId,
      product_name_snapshot: line.productNameSnapshot,
      portion_snapshot: line.portionSnapshot,
      unit_price_paise: line.unitPricePaise,
      quantity: line.quantity,
      line_total_paise: line.lineTotalPaise,
      selected_addons_snapshot: line.selectedAddonsSnapshot,
      instructions: line.instructions,
      addons: line.addons,
    }));

    const offerRedemptionPayload = quote.appliedOfferId
      ? {
          offer_id: quote.appliedOfferId,
          customer_id: effectiveCustomer.id,
          discount_applied_paise: quote.discountPaise,
        }
      : null;

    const loyaltyEntryType = quote.isLoyaltyRewardOrder ? 'redeem_ninth_free' : null;

    const order = await this.repository.createOrderWithSnapshots({
      orderPayload: {
        order_number: orderNumber,
        order_token: crypto.randomUUID(),
        brand_id: brand.id,
        outlet_id: outlet.id,
        customer_id: effectiveCustomer.id,
        address_snapshot: addressSnapshot,
        fulfillment_type: input.fulfillmentType || 'delivery',
        takeaway_slot: input.takeawaySlot || null,
        delivery_instruction: input.deliveryInstruction || null,
        subtotal_paise: quote.subtotalPaise,
        delivery_charge_paise: quote.deliveryChargePaise,
        tax_paise: quote.taxPaise,
        discount_paise: quote.discountPaise,
        total_paise: quote.totalPaise,
        applied_offer_id: quote.appliedOfferId,
        is_loyalty_reward_order: quote.isLoyaltyRewardOrder,
        payment_method: paymentMethodDb,
        payment_status: initialPaymentStatus,
        status: initialStatus,
        idempotency_key: input.idempotencyKey,
      },
      itemsPayload,
      initialStatusNote: isZeroPayReward
        ? '9th free loyalty order confirmed'
        : isCod
        ? 'COD order confirmed awaiting fulfillment'
        : 'Awaiting Razorpay payment verification',
      offerRedemptionPayload,
      loyaltyEntryType,
    });

    // 3. Dispatch kitchen print job immediately ONLY for already-approved COD or Free orders
    let razorpayOrder = null;
    if (!isCod && !isZeroPayReward) {
      const rzp = this.razorpayFactory(brand.slug);
      razorpayOrder = await createGatewayOrder(rzp.client, {
        amount: quote.totalPaise,
        currency: 'INR',
        receipt: orderNumber,
        notes: {
          orderId: order.id,
          orderNumber,
          brandSlug: brand.slug,
          outletId: outlet.id,
        },
      });

      await this.repository.upsertPaymentTransaction({
        order_id: order.id,
        brand_id: brand.id,
        outlet_id: outlet.id,
        provider: 'razorpay',
        provider_order_id: razorpayOrder.id,
        amount_paise: quote.totalPaise,
        currency: 'INR',
        status: 'pending',
        signature_verified: false,
      });
    } else {
      await this.dispatchApprovedOrderEffects(order, brand, { notifyConfirmed: false });
    }

    if (this.messagingService) {
      void this.messagingService.notifyOrderEvent({
        event: 'order_placed',
        order,
        brand,
      });
    }

    return {
      duplicate: false,
      order,
      quote,
      razorpay: razorpayOrder
        ? {
            orderId: razorpayOrder.id,
            amountPaise: razorpayOrder.amount,
            currency: razorpayOrder.currency,
            keyId: this.razorpayFactory(brand.slug).keyId,
          }
        : null,
    };
  }

  /**
   * Executes printer queue creation, Socket.IO outlet broadcast, and email receipt
   * ONLY after payment/COD state is authorized.
   */
  async dispatchApprovedOrderEffects(order, brand = null, { notifyConfirmed = true } = {}) {
    const resolvedBrand = brand || (await this.repository.getBrandBySlugOrId(order.brand_id));
    const fullOrder = order.order_items ? order : await this.repository.getOrderById(order.id);
    const payloadSnapshot = buildPrinterPayload({ order: fullOrder, brand: resolvedBrand });

    const { created } = await this.repository.createPrinterJobIfAbsent({
      order: fullOrder,
      payloadSnapshot,
    });

    if (created) {
      const io = this.getIo ? this.getIo() : null;
      emitPrintJobToOutlet(io, fullOrder, payloadSnapshot);
      void this.emailSender(
        {
          ...payloadSnapshot,
          email: fullOrder.address_snapshot?.recipientEmail || '',
          isFreeReward: fullOrder.is_loyalty_reward_order,
        },
        resolvedBrand
      );
      if (notifyConfirmed && this.messagingService) {
        void this.messagingService.notifyOrderEvent({
          event: 'order_confirmed',
          order: fullOrder,
          brand: resolvedBrand,
        });
      }
    }
  }

  async transitionOrderStatus({ orderId, nextStatus, actorUserId, actorRole, note = '' }) {
    const existing = await this.repository.getOrderById(orderId);
    if (!existing) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    }
    if (!isValidOrderTransition(existing.status, nextStatus)) {
      throw new AppError(
        400,
        'INVALID_ORDER_TRANSITION',
        `Cannot transition order from "${existing.status}" to "${nextStatus}".`
      );
    }

    const updated = await this.repository.updateOrderState({
      orderId: existing.id,
      nextStatus,
      actorUserId,
      actorType: 'admin',
      note,
    });

    await this.repository.writeAuditLog({
      actorUserId,
      actorRole,
      action: 'TRANSITION_ORDER_STATUS',
      targetTable: 'orders',
      targetId: existing.id,
      brandId: existing.brand_id,
      outletId: existing.outlet_id,
      oldData: { status: existing.status },
      newData: { status: nextStatus, note },
    });

    const mappedEvent = STATUS_TO_NOTIFICATION_EVENT[nextStatus];
    if (mappedEvent && this.messagingService) {
      const brand = await this.repository
        .getBrandBySlugOrId(existing.brand_id)
        .catch(() => null);
      void this.messagingService.notifyOrderEvent({
        event: mappedEvent,
        order: updated,
        brand,
      });
    }

    return updated;
  }
}

module.exports = {
  ALLOWED_ORDER_TRANSITIONS,
  isValidOrderTransition,
  sanitizeOrderForCustomer,
  buildPrinterPayload,
  OrderService,
};
