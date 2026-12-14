const express = require('express');
const { AppError, asyncHandler, sendOk } = require('../../utils/apiResponse');
const { verifyRazorpayV1Schema } = require('../../middleware/validateOrder');

function escapeHtmlAttr(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isAllowedAppRedirect(uri) {
  return /^(thebriyaniheritageapp:\/\/|exp:\/\/|exps:\/\/|https?:\/\/localhost[:/])/i.test(
    String(uri || '').trim()
  );
}

function createPaymentsRoutes({ repository, paymentService, authMw }) {
  const router = express.Router();

  // Lightweight Razorpay Checkout page for native mobile WebBrowser sessions (uses PUBLIC keyId only)
  router.get(
    '/razorpay/checkout-page',
    asyncHandler(async (req, res) => {
      const { keyId, orderId, amountPaise, currency = 'INR', orderNumber = '', brandName = 'FoodOps', customerName = '', customerPhone = '', redirectUri = '' } = req.query;
      if (!keyId || !orderId || !amountPaise || !isAllowedAppRedirect(redirectUri)) {
        throw new AppError(400, 'INVALID_CHECKOUT_PARAMS', 'Valid keyId, orderId, amountPaise and allowed redirectUri are required.');
      }

      const safeCfg = JSON.stringify({
        key: String(keyId),
        amount: Number(amountPaise),
        currency: String(currency),
        order_id: String(orderId),
        name: String(brandName),
        description: `Order ${String(orderNumber)}`,
        prefill: { name: String(customerName), contact: String(customerPhone) },
        redirectUri: String(redirectUri),
      }).replace(/</g, '\\u003c');

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self' https://checkout.razorpay.com https://api.razorpay.com; script-src 'self' 'unsafe-inline' https://checkout.razorpay.com; frame-src https://api.razorpay.com https://checkout.razorpay.com; style-src 'unsafe-inline';"
      );
      return res.status(200).send(`<!doctype html>
<html>
  <head>
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtmlAttr(brandName)} Checkout</title>
    <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
    <style>
      body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#fff8f5;color:#1c1917}
      .card{max-width:340px;padding:24px;border-radius:16px;background:#fff;box-shadow:0 8px 24px rgba(0,0,0,.08);text-align:center}
      button{background:#51001f;color:#fff;border:0;border-radius:10px;padding:12px 20px;font-weight:700;font-size:15px;cursor:pointer;width:100%}
    </style>
  </head>
  <body>
    <div class="card">
      <h3>${escapeHtmlAttr(brandName)}</h3>
      <p>Launching secure payment for Order ${escapeHtmlAttr(orderNumber)}...</p>
      <button id="pay-btn" type="button">Pay Now</button>
    </div>
    <script>
      (function () {
        var cfg = ${safeCfg};
        function sendBack(params) {
          var sep = cfg.redirectUri.indexOf('?') === -1 ? '?' : '&';
          var qs = Object.keys(params).map(function(k){ return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
          window.location.href = cfg.redirectUri + sep + qs;
        }
        function openCheckout() {
          if (!window.Razorpay) return sendBack({ status: 'failed', reason: 'Razorpay SDK blocked' });
          var rzp = new window.Razorpay({
            key: cfg.key,
            amount: cfg.amount,
            currency: cfg.currency,
            name: cfg.name,
            description: cfg.description,
            order_id: cfg.order_id,
            prefill: cfg.prefill,
            handler: function (resp) {
              sendBack({
                status: 'success',
                razorpay_order_id: resp.razorpay_order_id,
                razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature
              });
            },
            modal: {
              ondismiss: function () {
                sendBack({ status: 'cancelled' });
              }
            }
          });
          rzp.on('payment.failed', function (err) {
            sendBack({ status: 'failed', reason: (err && err.error && err.error.description) || 'Payment failed' });
          });
          rzp.open();
        }
        document.getElementById('pay-btn').addEventListener('click', openCheckout);
        window.addEventListener('load', openCheckout);
      })();
    </script>
  </body>
</html>`);
    })
  );

  // Client callback after Razorpay popup completes
  router.post(
    '/razorpay/verify',
    authMw.optionalAuth,
    asyncHandler(async (req, res) => {
      const parsed = verifyRazorpayV1Schema.parse(req.body);
      const order = parsed.orderId
        ? await repository.getOrderById(parsed.orderId)
        : parsed.orderNumber
        ? await repository.getOrderByNumber(parsed.orderNumber)
        : null;

      if (!order) {
        throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
      }

      // Enforce caller ownership when authenticated or validate guest order_token
      const guestToken = req.body?.orderToken || req.headers['x-order-token'];
      const ownsOrder = req.auth?.customer && order.customer_id === req.auth.customer.id;
      const tokenMatch = guestToken && String(guestToken) === String(order.order_token);
      if (!ownsOrder && !tokenMatch) {
        throw new AppError(403, 'FORBIDDEN', 'Valid session or orderToken is required to verify payment.');
      }

      const result = await paymentService.verifyRazorpayPayment({
        order,
        razorpayOrderId: parsed.razorpay_order_id,
        razorpayPaymentId: parsed.razorpay_payment_id,
        razorpaySignature: parsed.razorpay_signature,
      });

      return sendOk(res, result);
    })
  );

  // Raw-body Razorpay webhook route (:brandSlug optional, defaults tbh)
  // Expects req.rawBody Buffer (populated via express.raw middleware on mount)
  router.post(
    '/razorpay/webhook/:brandSlug?',
    asyncHandler(async (req, res) => {
      const rawBody = req.rawBody || req.body;
      const signatureHeader = req.headers['x-razorpay-signature'];
      const eventIdHeader = req.headers['x-razorpay-event-id'];

      const result = await paymentService.handleRazorpayWebhook({
        brandSlug: req.params.brandSlug || 'tbh',
        rawBody,
        signatureHeader,
        eventIdHeader,
      });

      return sendOk(res, result);
    })
  );

  return router;
}

module.exports = { createPaymentsRoutes };
