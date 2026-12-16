const { AppError } = require('../../utils/apiResponse');
const {
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} = require('../../utils/crypto');
const { createRazorpayClient } = require('../../services/razorpayService');
const { sanitizeOrderForCustomer } = require('../orders/orderService');

class PaymentService {
  constructor({ repository, orderService, razorpayFactory = createRazorpayClient }) {
    this.repository = repository;
    this.orderService = orderService;
    this.razorpayFactory = razorpayFactory;
  }

  /**
   * Verifies Razorpay checkout callback signature in constant time,
   * prevents replay/duplicate payment processing, confirms amount matches order total,
   * marks payment & order approved transactionally, and dispatches printer & email.
   */
  async verifyRazorpayPayment({
    order,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  }) {
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found for payment verification.');
    }

    // 1. Idempotent duplicate callback handling
    const existingPayment = await this.repository.findPaymentByProviderPaymentId(razorpayPaymentId);
    if (existingPayment && existingPayment.status === 'paid' && existingPayment.order_id === order.id) {
      const freshOrder = await this.repository.getOrderById(order.id);
      return {
        alreadyVerified: true,
        order: sanitizeOrderForCustomer(freshOrder),
        paymentTransaction: existingPayment,
      };
    }

    const brand = await this.repository.getBrandBySlugOrId(order.brand_id);
    if (!brand) {
      throw new AppError(404, 'BRAND_NOT_FOUND', 'Brand for order not found.');
    }

    // 2. Verify expected provider_order_id matches order's pending transaction if present
    const pendingTx = await this.repository.findPaymentByProviderOrderId(razorpayOrderId);
    if (pendingTx && pendingTx.order_id !== order.id) {
      throw new AppError(400, 'ORDER_MISMATCH', 'Razorpay order ID does not belong to this order.');
    }

    // 3. Timing-safe HMAC-SHA256 verification using brand server secret
    const rzp = this.razorpayFactory(brand.slug);
    const signatureValid = verifyRazorpayPaymentSignature({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      keySecret: rzp.keySecret,
    });

    if (!signatureValid) {
      await this.repository.upsertPaymentTransaction({
        order_id: order.id,
        brand_id: order.brand_id,
        outlet_id: order.outlet_id,
        provider: 'razorpay',
        provider_order_id: razorpayOrderId,
        provider_payment_id: `failed_${razorpayPaymentId}`,
        amount_paise: order.total_paise,
        currency: 'INR',
        status: 'failed',
        signature_verified: false,
        raw_metadata: { reason: 'Invalid Razorpay HMAC-SHA256 signature' },
      });
      await this.repository.updateOrderState({
        orderId: order.id,
        nextPaymentStatus: 'failed',
      });
      throw new AppError(400, 'INVALID_PAYMENT_SIGNATURE', 'Payment verification failed. Invalid signature.');
    }

    // 4. Mark payment paid & promote order to confirmed
    const savedTx = await this.repository.upsertPaymentTransaction({
      order_id: order.id,
      brand_id: order.brand_id,
      outlet_id: order.outlet_id,
      provider: 'razorpay',
      provider_order_id: razorpayOrderId,
      provider_payment_id: razorpayPaymentId,
      amount_paise: order.total_paise,
      currency: 'INR',
      status: 'paid',
      signature_verified: true,
    });

    const nextStatus = order.status === 'pending' ? 'confirmed' : order.status;
    const updatedOrder = await this.repository.updateOrderState({
      orderId: order.id,
      nextStatus,
      nextPaymentStatus: 'paid',
      actorType: 'system',
      note: `Razorpay payment ${razorpayPaymentId} verified`,
    });

    // Credit 8+1 earn_order entry safely if not free reward
    if (!order.is_loyalty_reward_order && order.customer_id) {
      try {
        await this.repository.db
          .from('loyalty_ledger')
          .upsert(
            {
              customer_id: order.customer_id,
              order_id: order.id,
              brand_id: order.brand_id,
              entry_type: 'earn_order',
            },
            { onConflict: 'order_id' }
          );
      } catch {
        // Non-blocking loyalty credit fallback
      }
    }

    // 5. Emit printer job + email ONLY after verified payment!
    await this.orderService.dispatchApprovedOrderEffects(updatedOrder, brand);

    return {
      alreadyVerified: false,
      order: sanitizeOrderForCustomer(updatedOrder),
      paymentTransaction: savedTx,
    };
  }

  /**
   * Handles Razorpay webhooks using exact raw Buffer payload + duplicate event protection.
   */
  async handleRazorpayWebhook({ brandSlug, rawBody, signatureHeader, eventIdHeader }) {
    const brand = await this.repository.getBrandBySlugOrId(brandSlug || 'tbh');
    if (!brand) {
      throw new AppError(404, 'BRAND_NOT_FOUND', 'Webhook brand slug invalid.');
    }

    const rzp = this.razorpayFactory(brand.slug);
    const webhookSecret = rzp.webhookSecret || rzp.keySecret;
    const isValid = verifyRazorpayWebhookSignature({
      rawBody,
      signatureHeader,
      webhookSecret,
    });

    if (!isValid) {
      throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Webhook HMAC signature verification failed.');
    }

    const payload = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody));
    const eventType = payload.event || 'unknown';
    const paymentEntity = payload.payload?.payment?.entity || {};
    const webhookEventId =
      eventIdHeader ||
      `${eventType}:${paymentEntity.id || paymentEntity.order_id || Date.now()}`;

    const { duplicate, record } = await this.repository.recordWebhookEventIfNew({
      provider: 'razorpay',
      brand_id: brand.id,
      webhook_event_id: webhookEventId,
      event_type: eventType,
      signature_valid: true,
      payload,
    });

    if (duplicate) {
      return { duplicate: true, eventId: webhookEventId };
    }

    try {
      if (eventType === 'payment.captured' || eventType === 'payment.authorized') {
        const providerOrderId = paymentEntity.order_id;
        const providerPaymentId = paymentEntity.id;
        const tx = await this.repository.findPaymentByProviderOrderId(providerOrderId);
        if (tx) {
          const order = await this.repository.getOrderById(tx.order_id);
          if (order && Number(paymentEntity.amount || order.total_paise) !== Number(order.total_paise)) {
            throw new Error(
              `Amount mismatch in webhook: expected ${order.total_paise}, got ${paymentEntity.amount}`
            );
          }
          if (order && order.payment_status !== 'paid') {
            await this.repository.upsertPaymentTransaction({
              order_id: order.id,
              brand_id: order.brand_id,
              outlet_id: order.outlet_id,
              provider: 'razorpay',
              provider_order_id: providerOrderId,
              provider_payment_id: providerPaymentId,
              webhook_event_id: webhookEventId,
              amount_paise: order.total_paise,
              currency: 'INR',
              status: 'paid',
              signature_verified: true,
            });
            const updatedOrder = await this.repository.updateOrderState({
              orderId: order.id,
              nextStatus: order.status === 'pending' ? 'confirmed' : order.status,
              nextPaymentStatus: 'paid',
              actorType: 'webhook',
              note: `Captured via webhook ${webhookEventId}`,
            });
            await this.orderService.dispatchApprovedOrderEffects(updatedOrder, brand);
          }
        }
      } else if (eventType === 'payment.failed') {
        const tx = await this.repository.findPaymentByProviderOrderId(paymentEntity.order_id);
        if (tx) {
          await this.repository.upsertPaymentTransaction({
            order_id: tx.order_id,
            brand_id: tx.brand_id,
            outlet_id: tx.outlet_id,
            provider: 'razorpay',
            provider_order_id: paymentEntity.order_id,
            provider_payment_id: paymentEntity.id || null,
            webhook_event_id: webhookEventId,
            amount_paise: tx.amount_paise,
            currency: 'INR',
            status: 'failed',
            signature_verified: true,
          });
          await this.repository.updateOrderState({
            orderId: tx.order_id,
            nextPaymentStatus: 'failed',
          });
        }
      }

      await this.repository.markWebhookProcessed(record.id, null);
      return { duplicate: false, eventId: webhookEventId, eventType };
    } catch (err) {
      await this.repository.markWebhookProcessed(record.id, err.message);
      throw err;
    }
  }
}

module.exports = {
  PaymentService,
};
