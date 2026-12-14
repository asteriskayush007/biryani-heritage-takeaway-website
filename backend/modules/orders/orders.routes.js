const express = require('express');
const { AppError, asyncHandler, sendOk } = require('../../utils/apiResponse');
const { cartQuoteSchema, createV1OrderSchema } = require('../../middleware/validateOrder');
const { sanitizeOrderForCustomer } = require('./orderService');

function createOrdersRoutes({ repository, orderService, authMw, brandCtx }) {
  const router = express.Router();

  // Authoritative Quote (replaces hardcoded client pricing & coupons)
  router.post(
    '/cart/quote',
    authMw.optionalAuth,
    brandCtx.resolveBrand,
    brandCtx.resolveOutlet({ required: true }),
    asyncHandler(async (req, res) => {
      const parsed = cartQuoteSchema.parse(req.body);
      const quote = await orderService.quoteCart({
        brand: req.brand,
        outlet: req.outlet,
        items: parsed.items,
        couponCode: parsed.couponCode || null,
        applyLoyaltyReward: parsed.applyLoyaltyReward,
        customerId: req.auth?.customer?.id || null,
        fulfillmentType: parsed.fulfillmentType,
      });

      return sendOk(res, {
        brandId: req.brand.id,
        brandSlug: req.brand.slug,
        outletId: req.outlet.id,
        ...quote,
      });
    })
  );

  // Authenticated Customer Order Placement (with server pricing, availability & idempotency)
  router.post(
    '/orders',
    authMw.requireCustomer,
    brandCtx.resolveBrand,
    brandCtx.resolveOutlet({ required: true }),
    asyncHandler(async (req, res) => {
      const parsed = createV1OrderSchema.parse(req.body);
      const result = await orderService.createVerifiedOrder({
        brand: req.brand,
        outlet: req.outlet,
        customer: req.auth.customer,
        input: parsed,
        allowGuest: false,
      });

      return sendOk(
        res,
        {
          duplicate: result.duplicate,
          order: sanitizeOrderForCustomer(result.order),
          orderToken: result.order.order_token,
          razorpay: result.razorpay,
        },
        result.duplicate ? 200 : 201
      );
    })
  );

  // Customer Order History
  router.get(
    '/orders',
    authMw.requireCustomer,
    asyncHandler(async (req, res) => {
      const orders = await repository.listOrders({ customerId: req.auth.customer.id });
      return sendOk(res, orders.map(sanitizeOrderForCustomer));
    })
  );

  // Secure Order Lookup (JWT owner OR orderNumber + orderToken)
  router.get(
    '/orders/:orderNumber',
    authMw.optionalAuth,
    asyncHandler(async (req, res) => {
      const order = await repository.getOrderByNumber(req.params.orderNumber);
      if (!order) {
        throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
      }

      const suppliedToken = req.query.token || req.headers['x-order-token'];
      const ownsOrder = req.auth?.customer && order.customer_id === req.auth.customer.id;
      const validGuestToken = suppliedToken && String(suppliedToken) === String(order.order_token);

      if (!ownsOrder && !validGuestToken) {
        throw new AppError(403, 'FORBIDDEN_ORDER_ACCESS', 'Not authorized to view this order.');
      }

      return sendOk(res, sanitizeOrderForCustomer(order));
    })
  );

  return router;
}

module.exports = { createOrdersRoutes };
