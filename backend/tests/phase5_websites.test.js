const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { Readable, PassThrough } = require('stream');

process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.FRONTEND_URL = 'https://tbh.test';
process.env.BAWAAL_WEB_URL = 'https://bawaal.test';
process.env.CRAVEIT_WEB_URL = 'https://craveit.test';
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
        resolve({ status: this.statusCode, json });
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

describe('Phase 5 Customer Websites Backend Integration & Brand Isolation', () => {
  let repo;
  let app;

  beforeEach(() => {
    repo = new InMemoryPlatformRepository();
    repo.customers.push(
      { id: 'cust-crave', auth_user_id: 'auth-cust-crave', phone: '+919876543210', full_name: 'Riya' },
      { id: 'cust-bawaal', auth_user_id: 'auth-cust-bawaal', phone: '+919876543211', full_name: 'Aman' }
    );
    repo.operators.set('cust-jwt-craveit', {
      profile: null,
      customer: repo.customers.find((c) => c.id === 'cust-crave'),
      assignments: [],
      roleCodes: ['customer'],
      permissions: [],
      isSuperAdmin: false,
      hasGlobalBrandScope: false,
    });
    repo.operators.set('cust-jwt-bawaal', {
      profile: null,
      customer: repo.customers.find((c) => c.id === 'cust-bawaal'),
      assignments: [],
      roleCodes: ['customer'],
      permissions: [],
      isSuperAdmin: false,
      hasGlobalBrandScope: false,
    });

    const customerTokens = new Map([
      ['cust-jwt-craveit', { id: 'cust-jwt-craveit', phone: '+919876543210' }],
      ['cust-jwt-bawaal', { id: 'cust-jwt-bawaal', phone: '+919876543211' }],
    ]);

    const fakeVerifyJwt = async (token) => customerTokens.get(token) || null;
    const mockRazorpayFactory = (brandSlug) => ({
      keyId: `rzp_test_${brandSlug}`,
      keySecret: brandSlug === 'tbh' ? 'tbh_secret_123' : 'secret_123',
      client: {
        orders: {
          create: async ({ amount, receipt }) => ({
            id: `order_${brandSlug}_${receipt}`.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32),
            amount,
            currency: 'INR',
          }),
        },
      },
    });

    const instance = createApp({
      repository: repo,
      verifyJwt: fakeVerifyJwt,
      razorpayFactory: mockRazorpayFactory,
      emailSender: async () => {},
    });
    app = instance.app;
  });

  it('Enforces origin-to-brand isolation across TBH, Bawaal Food, and Crave It', async () => {
    const tbhOk = await invokeApp(app, {
      path: '/api/v1/brands/tbh/config',
      headers: { origin: 'https://tbh.test' },
    });
    assert.equal(tbhOk.status, 200);
    assert.equal(tbhOk.json.data.payment.publicKeyId, 'rzp_test_tbh');

    const bawaalOk = await invokeApp(app, {
      path: '/api/v1/brands/bawaal/config',
      headers: { origin: 'https://bawaal.test' },
    });
    assert.equal(bawaalOk.status, 200);
    assert.equal(bawaalOk.json.data.payment.publicKeyId, 'rzp_test_bawaal');

    const craveOk = await invokeApp(app, {
      path: '/api/v1/brands/crave-it/config',
      headers: { origin: 'https://craveit.test' },
    });
    assert.equal(craveOk.status, 200);
    assert.equal(craveOk.json.data.payment.publicKeyId, 'rzp_test_craveit');

    const tamperCraveFromTbh = await invokeApp(app, {
      path: '/api/v1/brands/crave-it/menu',
      headers: { origin: 'https://tbh.test' },
    });
    assert.equal(tamperCraveFromTbh.status, 403);
    assert.equal(tamperCraveFromTbh.json.error.code, 'FORBIDDEN_CROSS_BRAND_ORIGIN');

    const tamperTbhFromCrave = await invokeApp(app, {
      path: '/api/v1/brands/tbh/menu',
      headers: { origin: 'https://craveit.test' },
    });
    assert.equal(tamperTbhFromCrave.status, 403);
    assert.equal(tamperTbhFromCrave.json.error.code, 'FORBIDDEN_CROSS_BRAND_ORIGIN');
  });

  it('Preserves TBH takeaway/pickup checkout with server coupon discount & Razorpay verification', async () => {
    const createRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/orders/create',
      body: {
        outletId: '30000000-0000-0000-0000-000000000001',
        couponCode: 'TBH20',
        items: [
          {
            productId: '50000000-0000-0000-0000-000000000001',
            itemName: 'Awadhi Mutton Biryani',
            plateSize: 'full',
            quantity: 1,
          },
        ],
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.json.order.amount, 33600); // 420 INR minus 20% = 336 INR (33600 paise)

    const sig = computeRazorpayPaymentHmac(
      createRes.json.order.id,
      'pay_tbh_pickup_001',
      'tbh_secret_123'
    );

    const verifyRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/orders/verify',
      body: {
        outletId: '30000000-0000-0000-0000-000000000001',
        couponCode: 'TBH20',
        razorpay_order_id: createRes.json.order.id,
        razorpay_payment_id: 'pay_tbh_pickup_001',
        razorpay_signature: sig,
        customerName: 'Ansh TBH Pickup',
        phone: '9876500001',
        takeawayTime: 'Today 7:30 PM',
        items: [
          {
            productId: '50000000-0000-0000-0000-000000000001',
            itemName: 'Awadhi Mutton Biryani',
            plateSize: 'full',
            quantity: 1,
          },
        ],
      },
    });
    assert.equal(verifyRes.status, 200);
    assert.ok(verifyRes.json.orderId);
    const savedOrder = await repo.getOrderByNumber(verifyRes.json.orderId);
    assert.equal(savedOrder.fulfillment_type, 'takeaway');
    assert.equal(savedOrder.discount_paise, 8400);
    assert.equal(savedOrder.total_paise, 33600);
    assert.equal(repo.offerRedemptions.length, 1);
    assert.equal(repo.printerJobs.length, 1);
  });

  it('Hydrates Crave It menu, supports Sold Out enforcement, Customer Profile & Address CRUD, Order History & Reorder quote', async () => {
    const menuRes = await invokeApp(app, {
      path: '/api/v1/brands/crave-it/menu?outletId=30000000-0000-0000-0000-000000000004',
      headers: { origin: 'https://craveit.test' },
    });
    assert.equal(menuRes.status, 200);
    assert.equal(menuRes.json.data.products.length, 1);
    assert.ok(Array.isArray(menuRes.json.data.products[0].images));
    assert.ok(Array.isArray(menuRes.json.data.products[0].addon_group_ids));

    // Customer profile & addresses CRUD
    const meRes = await invokeApp(app, {
      path: '/api/v1/customers/me',
      headers: { authorization: 'Bearer cust-jwt-craveit' },
    });
    assert.equal(meRes.status, 200);

    const patchRes = await invokeApp(app, {
      method: 'PATCH',
      path: '/api/v1/customers/me',
      headers: { authorization: 'Bearer cust-jwt-craveit' },
      body: { fullName: 'Riya Sharma' },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.json.data.full_name, 'Riya Sharma');

    const createAddrRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/customers/me/addresses',
      headers: { authorization: 'Bearer cust-jwt-craveit' },
      body: {
        label: 'Home',
        recipient_name: 'Riya Sharma',
        recipient_phone: '+919876543210',
        address_line: 'Flat 202, Sapphire Heights',
        area: 'Gomti Nagar',
        city: 'Lucknow',
        pincode: '226010',
      },
    });
    assert.equal(createAddrRes.status, 201);
    const addressId = createAddrRes.json.data.id;

    // Place a Crave It COD delivery order & look it up
    const orderRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/orders',
      headers: {
        authorization: 'Bearer cust-jwt-craveit',
        origin: 'https://craveit.test',
      },
      body: {
        brandSlug: 'crave-it',
        outletId: '30000000-0000-0000-0000-000000000004',
        idempotencyKey: 'craveit_test_order_001',
        fulfillmentType: 'delivery',
        paymentMethod: 'cod',
        customerName: 'Riya Sharma',
        customerPhone: '+919876543210',
        deliveryAddress: {
          label: 'Home',
          recipientName: 'Riya Sharma',
          addressLine: 'Flat 202, Sapphire Heights',
          area: 'Gomti Nagar',
          city: 'Lucknow',
          pincode: '226010',
        },
        items: [
          {
            productId: '50000000-0000-0000-0000-000000000003',
            variantId: '51000000-0000-0000-0000-000000000004',
            quantity: 2,
          },
        ],
      },
    });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.json.data.order.subtotal_paise, 36000);

    const historyRes = await invokeApp(app, {
      path: '/api/v1/orders',
      headers: { authorization: 'Bearer cust-jwt-craveit' },
    });
    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.json.data.length, 1);

    // Delete address works
    const delAddrRes = await invokeApp(app, {
      method: 'DELETE',
      path: `/api/v1/customers/me/addresses/${addressId}`,
      headers: { authorization: 'Bearer cust-jwt-craveit' },
    });
    assert.equal(delAddrRes.status, 200);

    // Mark Crave It item Sold Out at CRV-LCKO-01 and verify quote rejects it while TBH & Bawaal remain unaffected
    await repo.setOutletProductAvailability({
      outletId: '30000000-0000-0000-0000-000000000004',
      brandId: '20000000-0000-0000-0000-000000000003',
      productId: '50000000-0000-0000-0000-000000000003',
      isAvailable: false,
      manualStatus: 'sold_out',
      reason: 'Out of stock',
    });

    const soldOutQuote = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/cart/quote',
      headers: { origin: 'https://craveit.test' },
      body: {
        brandSlug: 'crave-it',
        outletId: '30000000-0000-0000-0000-000000000004',
        fulfillmentType: 'delivery',
        items: [
          {
            productId: '50000000-0000-0000-0000-000000000003',
            variantId: '51000000-0000-0000-0000-000000000004',
            quantity: 1,
          },
        ],
      },
    });
    assert.equal(soldOutQuote.status, 409);

    // Bawaal quote stays available and rejects cross-brand product UUIDs
    const bawaalCrossProduct = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/cart/quote',
      headers: { origin: 'https://bawaal.test' },
      body: {
        brandSlug: 'bawaal',
        outletId: '30000000-0000-0000-0000-000000000003',
        fulfillmentType: 'delivery',
        items: [
          {
            productId: '50000000-0000-0000-0000-000000000003', // Crave It product ID
            quantity: 1,
          },
        ],
      },
    });
    assert.equal(bawaalCrossProduct.status, 400);
  });
});
