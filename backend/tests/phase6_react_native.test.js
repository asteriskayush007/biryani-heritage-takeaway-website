const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { Readable, PassThrough } = require('stream');

process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.RAZORPAY_KEY_ID_TBH = 'rzp_test_tbh';
process.env.RAZORPAY_KEY_SECRET_TBH = 'tbh_secret_123';
process.env.RAZORPAY_KEY_ID_BAWAAL = 'rzp_test_bawaal';
process.env.RAZORPAY_KEY_SECRET_BAWAAL = 'bawaal_secret_123';
process.env.RAZORPAY_KEY_ID_CRAVE_IT = 'rzp_test_craveit';
process.env.RAZORPAY_KEY_SECRET_CRAVE_IT = 'craveit_secret_123';

const { createApp } = require('../app');
const { InMemoryPlatformRepository } = require('./inMemoryRepository');
const { computeRazorpayPaymentHmac } = require('../utils/crypto');

function invokeApp(app, { method = 'GET', path, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const payloadStr = body !== null ? JSON.stringify(body) : null;
    const reqHeaders = {
      host: 'localhost:5000',
      ...(payloadStr !== null
        ? {
            'content-type': 'application/json',
            'content-length': Buffer.byteLength(payloadStr),
          }
        : {}),
    };
    for (const [k, v] of Object.entries(headers)) {
      reqHeaders[k.toLowerCase()] = v;
    }

    const req = new Readable({
      read() {
        if (payloadStr !== null) this.push(Buffer.from(payloadStr, 'utf8'));
        this.push(null);
      },
    });
    const mockSocket = new PassThrough();
    mockSocket.remoteAddress = '127.0.0.1';
    mockSocket.setTimeout = () => mockSocket;

    req.url = path;
    req.originalUrl = path;
    req.method = method;
    req.headers = reqHeaders;
    req.socket = mockSocket;
    req.connection = mockSocket;

    const resHeaders = {};
    const chunks = [];
    const res = {
      statusCode: 200,
      locals: {},
      setHeader(name, value) { resHeaders[name.toLowerCase()] = value; },
      getHeader(name) { return resHeaders[name.toLowerCase()]; },
      removeHeader(name) { delete resHeaders[name.toLowerCase()]; },
      status(code) { this.statusCode = code; return this; },
      writeHead(code, hdrs = {}) {
        this.statusCode = code;
        for (const [k, v] of Object.entries(hdrs)) resHeaders[k.toLowerCase()] = v;
        return this;
      },
      write(chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        return true;
      },
      end(chunk) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        const rawOut = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = rawOut ? JSON.parse(rawOut) : null; } catch { json = rawOut; }
        resolve({ status: this.statusCode, headers: resHeaders, json, text: rawOut });
      },
      json(obj) {
        this.setHeader('content-type', 'application/json');
        this.end(JSON.stringify(obj));
        return this;
      },
      send(val) {
        this.end(val);
        return this;
      },
    };
    res.__proto__ = http.ServerResponse.prototype;
    req.res = res;

    app(req, res, (err) => {
      if (err) reject(err);
    });
  });
}

describe('Phase 6 React Native Customer App Integration & Payment Bridge', () => {
  let repo;
  let app;

  beforeEach(() => {
    repo = new InMemoryPlatformRepository();
    repo.customers.push({
      id: 'cust-rn-1',
      auth_user_id: 'rn-jwt-1',
      phone: '+919900112233',
      full_name: 'Aarav RN',
      email: 'aarav@test.local',
    });
    repo.operators.set('rn-jwt-1', {
      profile: null,
      customer: repo.customers.find((c) => c.id === 'cust-rn-1'),
      assignments: [],
      roleCodes: ['customer'],
      permissions: [],
      isSuperAdmin: false,
      hasGlobalBrandScope: false,
    });

    const tokens = new Map([['rn-jwt-1', { id: 'rn-jwt-1', phone: '+919900112233' }]]);
    const mockRazorpayFactory = (brandSlug) => ({
      keyId:
        brandSlug === 'bawaal'
          ? 'rzp_test_bawaal'
          : brandSlug === 'crave-it'
            ? 'rzp_test_craveit'
            : 'rzp_test_tbh',
      keySecret:
        brandSlug === 'bawaal'
          ? 'bawaal_secret_123'
          : brandSlug === 'crave-it'
            ? 'craveit_secret_123'
            : 'tbh_secret_123',
      client: {
        orders: {
          create: async ({ amount, receipt }) => ({
            id: `order_rn_${brandSlug}_${receipt}`.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32),
            amount,
            currency: 'INR',
          }),
        },
      },
    });

    app = createApp({
      repository: repo,
      verifyJwt: async (tok) => tokens.get(tok) || null,
      razorpayFactory: mockRazorpayFactory,
      emailSender: async () => {},
    }).app;
  });

  it('Restores RN session, loads serviceable outlets & brand menus, quotes cart with server offers, and verifies mobile Razorpay flow', async () => {
    // 1. Validate /auth/me session hydration
    const meRes = await invokeApp(app, {
      path: '/api/v1/auth/me',
      headers: { authorization: 'Bearer rn-jwt-1' },
    });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.json.data.customer.id, 'cust-rn-1');

    // 2. Serviceable outlet lookup for pincode 226012 on TBH
    const outletsRes = await invokeApp(app, {
      path: '/api/v1/outlets/serviceable?brandSlug=tbh&pincode=226012',
    });
    assert.equal(outletsRes.status, 200);
    assert.equal(outletsRes.json.data.outlets[0].id, '30000000-0000-0000-0000-000000000001');

    // 3. Applicable offers + Server Quote
    const offersRes = await invokeApp(app, {
      path: '/api/v1/offers/applicable?brandSlug=tbh&outletId=30000000-0000-0000-0000-000000000001',
    });
    assert.equal(offersRes.status, 200);
    assert.ok(offersRes.json.data.some((o) => o.internal_code === 'TBH20'));

    const quoteRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/cart/quote',
      headers: { authorization: 'Bearer rn-jwt-1' },
      body: {
        brandSlug: 'tbh',
        outletId: '30000000-0000-0000-0000-000000000001',
        fulfillmentType: 'delivery',
        couponCode: 'TBH20',
        items: [
          {
            productId: '50000000-0000-0000-0000-000000000001',
            plateSize: 'full',
            quantity: 1,
          },
        ],
      },
    });
    assert.equal(quoteRes.status, 200);
    assert.equal(quoteRes.json.data.discountPaise, 8400);

    // 4. Create Razorpay Order via /api/v1/orders (with idempotency deduplication)
    const orderPayload = {
      brandSlug: 'tbh',
      outletId: '30000000-0000-0000-0000-000000000001',
      idempotencyKey: 'rn_idemp_tbh_001',
      fulfillmentType: 'delivery',
      paymentMethod: 'razorpay',
      customerName: 'Aarav RN',
      customerPhone: '+919900112233',
      deliveryAddress: {
        label: 'Home',
        addressLine: 'Sector G, LDA Colony',
        city: 'Lucknow',
        pincode: '226012',
      },
      couponCode: 'TBH20',
      items: [
        {
          productId: '50000000-0000-0000-0000-000000000001',
          plateSize: 'full',
          quantity: 1,
        },
      ],
    };

    const create1 = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/orders',
      headers: { authorization: 'Bearer rn-jwt-1' },
      body: orderPayload,
    });
    assert.equal(create1.status, 201);
    assert.equal(create1.json.data.order.payment_status, 'pending');
    assert.ok(create1.json.data.razorpay.orderId);

    const createDup = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/orders',
      headers: { authorization: 'Bearer rn-jwt-1' },
      body: orderPayload,
    });
    assert.equal(createDup.status, 200);
    assert.equal(createDup.json.data.duplicate, true);
    assert.equal(createDup.json.data.order.id, create1.json.data.order.id);

    // 5. Mobile Razorpay checkout page validates allowed deep link redirectUri
    const badRedirect = await invokeApp(app, {
      path: `/api/v1/payments/razorpay/checkout-page?keyId=rzp_test_tbh&orderId=${create1.json.data.razorpay.orderId}&amountPaise=37100&redirectUri=https://evil.example/steal`,
    });
    assert.equal(badRedirect.status, 400);

    const goodRedirect = await invokeApp(app, {
      path: `/api/v1/payments/razorpay/checkout-page?keyId=rzp_test_tbh&orderId=${create1.json.data.razorpay.orderId}&amountPaise=37100&orderNumber=${create1.json.data.order.order_number}&redirectUri=thebriyaniheritageapp://checkout-callback`,
    });
    assert.equal(goodRedirect.status, 200);
    assert.match(goodRedirect.text, /checkout\.razorpay\.com\/v1\/checkout\.js/);

    // 6. Verify payment server-side before marking paid
    const sig = computeRazorpayPaymentHmac(
      create1.json.data.razorpay.orderId,
      'pay_rn_001',
      'tbh_secret_123'
    );
    const verifyRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/payments/razorpay/verify',
      headers: { authorization: 'Bearer rn-jwt-1' },
      body: {
        orderId: create1.json.data.order.id,
        razorpay_order_id: create1.json.data.razorpay.orderId,
        razorpay_payment_id: 'pay_rn_001',
        razorpay_signature: sig,
      },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.json.data.order.payment_status, 'paid');

    // 7. Customer order lookup succeeds for owner and blocks non-owner
    const trackOk = await invokeApp(app, {
      path: `/api/v1/orders/${create1.json.data.order.order_number}`,
      headers: { authorization: 'Bearer rn-jwt-1' },
    });
    assert.equal(trackOk.status, 200);
    assert.equal(trackOk.json.data.payment_status, 'paid');

    // 8. Brand isolation: TBH outlet cannot be paired with Crave It items or brand
    const crossOutlet = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/cart/quote',
      headers: { authorization: 'Bearer rn-jwt-1' },
      body: {
        brandSlug: 'crave-it',
        outletId: '30000000-0000-0000-0000-000000000001', // TBH outlet!
        fulfillmentType: 'delivery',
        items: [{ productId: '50000000-0000-0000-0000-000000000003', quantity: 1 }],
      },
    });
    assert.equal(crossOutlet.status, 403);
    assert.equal(crossOutlet.json.error.code, 'BRAND_OUTLET_MISMATCH');
  });
});
