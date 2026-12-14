const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { Readable, PassThrough } = require('stream');

process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.FRONTEND_URL = 'https://tbh.test';
process.env.BAWAAL_WEB_URL = 'https://bawaal.test';
process.env.CRAVEIT_WEB_URL = 'https://craveit.test';
process.env.PRINTER_API_KEY = 'test-printer-secret-key';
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
        resolve({ status: this.statusCode, headers: resHeaders, json });
      },
      json(obj) {
        this.setHeader('content-type', 'application/json');
        this.end(JSON.stringify(obj));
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

describe('Phase 8 Final End-to-End QA, Multi-Brand Matrix & Security Verification', () => {
  let repo;
  let app;

  beforeEach(() => {
    repo = new InMemoryPlatformRepository();
    repo.customers.push({
      id: 'cust-e2e-1',
      auth_user_id: 'cust-e2e-jwt',
      phone: '+919988776655',
      full_name: 'E2E Patron',
    });
    repo.operators.set('cust-e2e-jwt', {
      profile: null,
      customer: repo.customers.find((c) => c.id === 'cust-e2e-1'),
      assignments: [],
      roleCodes: ['customer'],
      permissions: [],
      isSuperAdmin: false,
      hasGlobalBrandScope: false,
    });
    repo.operators.set('user-crave-admin', {
      profile: { id: 'user-crave-admin', email: 'crave@test', full_name: 'Crave Brand Admin' },
      customer: null,
      assignments: [
        {
          is_active: true,
          brand_id: '20000000-0000-0000-0000-000000000003',
          outlet_id: null,
          roles: { code: 'brand_admin' },
        },
      ],
      roleCodes: ['brand_admin'],
      permissions: ['orders:manage', 'menu:manage', 'inventory:manage', 'availability:manage', 'payments:view'],
      isSuperAdmin: false,
      hasGlobalBrandScope: false,
    });

    const tokens = new Map([
      ['cust-e2e-jwt', { id: 'cust-e2e-jwt', phone: '+919988776655' }],
      ['user-super', { id: 'user-super', email: 'super@test' }],
      ['user-tbh-admin', { id: 'user-tbh-admin', email: 'tbh-admin@test' }],
      ['user-bawaal-admin', { id: 'user-bawaal-admin', email: 'bawaal@test' }],
      ['user-crave-admin', { id: 'user-crave-admin', email: 'crave@test' }],
    ]);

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
            id: `e2e_${brandSlug}_${receipt}`.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32),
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

  it('Executes full lifecycle: customer menu/offer/checkout -> Razorpay verify -> Admin status progression -> Kitchen Printer -> customer history', async () => {
    // 1. Customer browses brand config, menu & offers
    const cfg = await invokeApp(app, { path: '/api/v1/brands/tbh/config', headers: { origin: 'https://tbh.test' } });
    assert.equal(cfg.status, 200);
    const outletId = cfg.json.data.outlets[0].id;

    const menu = await invokeApp(app, { path: `/api/v1/brands/tbh/menu?outletId=${outletId}` });
    assert.equal(menu.status, 200);
    const dish = menu.json.data.products[0];
    const variant = dish.variants.find((v) => v.portion_key === 'full');

    // 2. Customer quotes & creates order with TBH20
    const quote = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/cart/quote',
      headers: { authorization: 'Bearer cust-e2e-jwt', origin: 'https://tbh.test' },
      body: {
        brandSlug: 'tbh',
        outletId,
        fulfillmentType: 'delivery',
        couponCode: 'TBH20',
        items: [{ productId: dish.id, variantId: variant.id, plateSize: 'full', quantity: 1 }],
      },
    });
    assert.equal(quote.status, 200);
    assert.equal(quote.json.data.discountPaise, 8400);

    const createOrder = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/orders',
      headers: { authorization: 'Bearer cust-e2e-jwt', origin: 'https://tbh.test' },
      body: {
        brandSlug: 'tbh',
        outletId,
        idempotencyKey: 'e2e_lifecycle_001',
        fulfillmentType: 'delivery',
        paymentMethod: 'razorpay',
        customerName: 'E2E Patron',
        customerPhone: '+919988776655',
        deliveryAddress: { label: 'Home', addressLine: 'LDA Colony', city: 'Lucknow', pincode: '226012' },
        couponCode: 'TBH20',
        items: [{ productId: dish.id, variantId: variant.id, plateSize: 'full', quantity: 1 }],
      },
    });
    assert.equal(createOrder.status, 201);
    const orderUuid = createOrder.json.data.order.id;
    const orderNumber = createOrder.json.data.order.order_number;

    // 3. Payment verified server-side -> Printer job queued
    const sig = computeRazorpayPaymentHmac(createOrder.json.data.razorpay.orderId, 'pay_e2e_001', 'tbh_secret_123');
    const verifyRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/payments/razorpay/verify',
      headers: { authorization: 'Bearer cust-e2e-jwt' },
      body: {
        orderId: orderUuid,
        razorpay_order_id: createOrder.json.data.razorpay.orderId,
        razorpay_payment_id: 'pay_e2e_001',
        razorpay_signature: sig,
      },
    });
    assert.equal(verifyRes.status, 200);

    // 4. Kitchen thermal printer (outlet-scoped) pulls authorized job; unrelated outlet printer sees 0
    const printerTbhA = await invokeApp(app, {
      path: '/api/v1/printer/unprinted',
      headers: { 'x-printer-api-key': 'test-printer-secret-key', 'x-printer-outlet-ids': outletId },
    });
    assert.equal(printerTbhA.status, 200);
    assert.ok(printerTbhA.json.data.jobs.some((o) => o.orderId === orderNumber));

    const printerOtherOutlet = await invokeApp(app, {
      path: '/api/v1/printer/unprinted',
      headers: {
        'x-printer-api-key': 'test-printer-secret-key',
        'x-printer-outlet-ids': '30000000-0000-0000-0000-000000000004', // Crave It outlet
      },
    });
    assert.equal(printerOtherOutlet.status, 200);
    assert.equal(printerOtherOutlet.json.data.jobs.some((o) => o.orderId === orderNumber), false);

    // 5. Admin transitions order confirmed -> preparing -> ready -> out_for_delivery -> delivered
    for (const nextStatus of ['preparing', 'ready', 'out_for_delivery', 'delivered']) {
      const tr = await invokeApp(app, {
        method: 'POST',
        path: `/api/v1/admin/orders/${orderUuid}/transition`,
        headers: { authorization: 'Bearer user-tbh-admin' },
        body: { nextStatus, note: `E2E stage ${nextStatus}` },
      });
      assert.equal(tr.status, 200);
      assert.equal(tr.json.data.status, nextStatus);
    }

    // Audit log recorded admin status transitions
    assert.ok(repo.auditLogs.some((l) => l.action === 'TRANSITION_ORDER_STATUS' && l.targetId === orderUuid));

    // 6. Customer sees delivered status in tracking & history
    const custTrack = await invokeApp(app, {
      path: `/api/v1/orders/${orderNumber}`,
      headers: { authorization: 'Bearer cust-e2e-jwt' },
    });
    assert.equal(custTrack.status, 200);
    assert.equal(custTrack.json.data.status, 'delivered');

    const custHist = await invokeApp(app, {
      path: '/api/v1/orders',
      headers: { authorization: 'Bearer cust-e2e-jwt' },
    });
    assert.equal(custHist.status, 200);
    assert.ok(custHist.json.data.some((o) => o.order_number === orderNumber && o.status === 'delivered'));
  });

  it('Enforces complete 3-way brand isolation (TBH <-> Bawaal <-> Crave It) & blocks customer admin escalation', async () => {
    // Customer tries admin endpoint -> 403
    const custAdmin = await invokeApp(app, {
      path: '/api/v1/admin/orders?brandSlug=tbh',
      headers: { authorization: 'Bearer cust-e2e-jwt' },
    });
    assert.equal(custAdmin.status, 403);
    assert.equal(custAdmin.json.error.code, 'FORBIDDEN_PERMISSION');

    // TBH Admin tries Bawaal & Crave It admin orders -> 403
    for (const targetBrandId of ['20000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003']) {
      const r = await invokeApp(app, {
        path: `/api/v1/admin/orders?brandId=${targetBrandId}`,
        headers: { authorization: 'Bearer user-tbh-admin' },
      });
      assert.equal(r.status, 403);
    }

    // Bawaal Admin tries TBH & Crave It -> 403
    for (const targetBrandId of ['20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003']) {
      const r = await invokeApp(app, {
        path: `/api/v1/admin/orders?brandId=${targetBrandId}`,
        headers: { authorization: 'Bearer user-bawaal-admin' },
      });
      assert.equal(r.status, 403);
    }

    // Crave It Admin tries TBH & Bawaal -> 403
    for (const targetBrandId of ['20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002']) {
      const r = await invokeApp(app, {
        path: `/api/v1/admin/orders?brandId=${targetBrandId}`,
        headers: { authorization: 'Bearer user-crave-admin' },
      });
      assert.equal(r.status, 403);
    }

    // Unlisted CORS origin receives no Access-Control-Allow-Origin header
    const allowedCors = await invokeApp(app, {
      path: '/api/v1/health',
      headers: { origin: 'https://tbh.test' },
    });
    assert.equal(allowedCors.headers['access-control-allow-origin'], 'https://tbh.test');

    const blockedCors = await invokeApp(app, {
      path: '/api/v1/health',
      headers: { origin: 'https://evil-attacker.example' },
    });
    assert.equal(blockedCors.headers['access-control-allow-origin'], undefined);

    // Zod validation rejects invalid quote quantities with 400 VALIDATION_ERROR
    const invalidQuote = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/cart/quote',
      body: {
        brandSlug: 'tbh',
        outletId: '30000000-0000-0000-0000-000000000001',
        items: [{ itemName: 'Awadhi Mutton Biryani', quantity: -5 }],
      },
    });
    assert.equal(invalidQuote.status, 400);
    assert.equal(invalidQuote.json.error.code, 'VALIDATION_ERROR');
  });
});
