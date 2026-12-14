const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { Readable, PassThrough } = require('stream');

process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';

const { createApp } = require('../app');
const { InMemoryPlatformRepository } = require('./inMemoryRepository');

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

describe('Phase 4 Admin Operations & RBAC Integration Suite', () => {
  let repo;
  let app;

  beforeEach(() => {
    repo = new InMemoryPlatformRepository();
    const fakeVerifyJwt = async (token) => {
      if (!repo.operators.has(token)) return null;
      return {
        id: token,
        email: repo.operators.get(token).profile?.email || `${token}@test.local`,
      };
    };
    const instance = createApp({ repository: repo, verifyJwt: fakeVerifyJwt });
    app = instance.app;
  });

  it('Category and Product + Variant + Addon CRUD persists and isolates brands', async () => {
    // 1. Create Category for TBH
    const catRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/admin/categories',
      headers: { Authorization: 'Bearer user-tbh-admin' },
      body: { brandSlug: 'tbh', name: 'Nawabi Kebabs', slug: 'nawabi-kebabs', sortOrder: 2 },
    });
    assert.equal(catRes.status, 201);
    const catId = catRes.json.data.id;

    // Update category
    const catPatch = await invokeApp(app, {
      method: 'PATCH',
      path: `/api/v1/admin/categories/${catId}`,
      headers: { Authorization: 'Bearer user-tbh-admin' },
      body: { name: 'Royal Kebabs' },
    });
    assert.equal(catPatch.status, 200);
    assert.equal(catPatch.json.data.name, 'Royal Kebabs');

    // Bawaal Admin blocked from updating TBH category
    const crossCat = await invokeApp(app, {
      method: 'PATCH',
      path: `/api/v1/admin/categories/${catId}`,
      headers: { Authorization: 'Bearer user-bawaal-admin' },
      body: { name: 'Hijacked' },
    });
    assert.equal(crossCat.status, 403);

    // 2. Create Product under new TBH category
    const prodRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/admin/products',
      headers: { Authorization: 'Bearer user-tbh-admin' },
      body: {
        brandSlug: 'tbh',
        categoryId: catId,
        sku: 'TBH-GAL-KEB',
        name: 'Galauti Kebab',
        isVeg: false,
        imageUrl: 'https://cdn.example.com/galauti.jpg',
        variants: [{ portionKey: 'full', label: '6 Pieces', pricePaise: 26000, isDefault: true }],
      },
    });
    assert.equal(prodRes.status, 201);
    const prodId = prodRes.json.data.id;
    const variantId = prodRes.json.data.variants[0].id;

    // Update variant price
    const varPatch = await invokeApp(app, {
      method: 'PATCH',
      path: `/api/v1/admin/variants/${variantId}`,
      headers: { Authorization: 'Bearer user-tbh-admin' },
      body: { pricePaise: 28000 },
    });
    assert.equal(varPatch.status, 200);
    assert.equal(varPatch.json.data.price_paise, 28000);

    // Create addon
    const addonRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/admin/addons',
      headers: { Authorization: 'Bearer user-tbh-admin' },
      body: {
        brandSlug: 'tbh',
        addonGroupId: '52000000-0000-0000-0000-000000000001',
        name: 'Mint Chutney Extra',
        pricePaise: 2500,
      },
    });
    assert.equal(addonRes.status, 201);

    // Archive product & verify
    const archRes = await invokeApp(app, {
      method: 'DELETE',
      path: `/api/v1/admin/products/${prodId}`,
      headers: { Authorization: 'Bearer user-tbh-admin' },
    });
    assert.equal(archRes.status, 200);
    assert.equal(archRes.json.data.is_archived, true);
  });

  it('Sold Out at Outlet A never affects Outlet B and records availability history', async () => {
    // Toggle Outlet A product to Sold Out
    const toggleRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/inventory/outlets/30000000-0000-0000-0000-000000000001/sold-out',
      headers: { Authorization: 'Bearer user-kitchen-a' },
      body: {
        productId: '50000000-0000-0000-0000-000000000001',
        isAvailable: false,
        manualStatus: 'sold_out',
        reason: 'Evening batch over',
      },
    });
    assert.equal(toggleRes.status, 200);
    assert.equal(toggleRes.json.data.is_available, false);

    // Outlet B still Available
    const outletBAv = await invokeApp(app, {
      method: 'GET',
      path: '/api/v1/inventory/outlets/30000000-0000-0000-0000-000000000002/availability',
    });
    assert.equal(outletBAv.status, 200);
    const outletBItem = outletBAv.json.data.availability.find(
      (a) => a.product_id === '50000000-0000-0000-0000-000000000001'
    );
    assert.equal(outletBItem.is_available, true);

    // History captured
    const histRes = await invokeApp(app, {
      method: 'GET',
      path: '/api/v1/inventory/outlets/30000000-0000-0000-0000-000000000001/sold-out-history',
      headers: { Authorization: 'Bearer user-kitchen-a' },
    });
    assert.equal(histRes.status, 200);
    assert.equal(histRes.json.data.length, 1);
    assert.equal(histRes.json.data[0].reason, 'Evening batch over');
  });

  it('Orders PII is masked for Kitchen Staff while Full PII visible to Outlet Manager', async () => {
    await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/orders',
      headers: { Authorization: 'Bearer user-cust-1' },
      body: {
        brandSlug: 'tbh',
        outletId: '30000000-0000-0000-0000-000000000001',
        idempotencyKey: 'pii-check-001',
        paymentMethod: 'cod',
        customerName: 'Cust One',
        customerPhone: '+919900001234',
        items: [{ productId: '50000000-0000-0000-0000-000000000001', quantity: 1, plateSize: 'full' }],
      },
    });

    const kitchenOrders = await invokeApp(app, {
      method: 'GET',
      path: '/api/v1/admin/orders?brandSlug=tbh&outletId=30000000-0000-0000-0000-000000000001',
      headers: { Authorization: 'Bearer user-kitchen-a' },
    });
    assert.equal(kitchenOrders.status, 200);
    assert.equal(kitchenOrders.json.data[0].address_snapshot.piiMasked, true);
    assert.ok(kitchenOrders.json.data[0].address_snapshot.recipientPhone.includes('*'));

    const mgrOrders = await invokeApp(app, {
      method: 'GET',
      path: '/api/v1/admin/orders?brandSlug=tbh&outletId=30000000-0000-0000-0000-000000000001',
      headers: { Authorization: 'Bearer user-tbh-outlet-a' },
    });
    assert.equal(mgrOrders.status, 200);
    assert.equal(mgrOrders.json.data[0].address_snapshot.recipientPhone, '+919900001234');
  });

  it('Offer Manager creates, targets, pauses & reports Global Offers independently without Menu/Payment access', async () => {
    const createOfferRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/offers',
      headers: { Authorization: 'Bearer user-offer-mgr' },
      body: {
        internalCode: 'ROYAL15',
        name: '15% Off Multi-Brand Feast',
        offerType: 'promo_code',
        status: 'active',
        brandScopeMode: 'specific',
        outletScopeMode: 'all_of_selected_brands',
        productScopeMode: 'all',
        discountKind: 'percentage',
        percentageValue: 15,
        minOrderPaise: 30000,
        maxDiscountCapPaise: 15000,
        startDate: '2026-01-01',
        endDate: '2099-12-31',
        brandIds: ['20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002'],
      },
    });
    assert.equal(createOfferRes.status, 201);
    const offerId = createOfferRes.json.data.id;

    // Status toggle via central backend
    const pauseRes = await invokeApp(app, {
      method: 'PATCH',
      path: `/api/v1/offers/${offerId}/status`,
      headers: { Authorization: 'Bearer user-offer-mgr' },
      body: { status: 'paused' },
    });
    assert.equal(pauseRes.status, 200);
    assert.equal(pauseRes.json.data.status, 'paused');

    // Summary report works
    const reportRes = await invokeApp(app, {
      method: 'GET',
      path: '/api/v1/offers/analytics/summary',
      headers: { Authorization: 'Bearer user-offer-mgr' },
    });
    assert.equal(reportRes.status, 200);
    assert.ok(reportRes.json.data.byOffer.some((o) => o.internalCode === 'ROYAL15'));

    // Offer Manager blocked from Payments & Menu CRUD -> 403
    const deniedMenu = await invokeApp(app, {
      method: 'GET',
      path: '/api/v1/admin/products?brandSlug=tbh',
      headers: { Authorization: 'Bearer user-offer-mgr' },
    });
    assert.equal(deniedMenu.status, 403);

    const deniedPay = await invokeApp(app, {
      method: 'GET',
      path: '/api/v1/admin/payments?brandSlug=tbh',
      headers: { Authorization: 'Bearer user-offer-mgr' },
    });
    assert.equal(deniedPay.status, 403);
  });

  it('Payments, Sales Reports, Staff CRUD & Outlet Settings enforce scope and never expose secrets', async () => {
    // Place one paid COD order for report data
    await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/orders',
      headers: { Authorization: 'Bearer user-cust-1' },
      body: {
        brandSlug: 'tbh',
        outletId: '30000000-0000-0000-0000-000000000001',
        idempotencyKey: 'report-ord-001',
        paymentMethod: 'cod',
        customerName: 'Cust One',
        customerPhone: '+919900000001',
        items: [{ productId: '50000000-0000-0000-0000-000000000001', quantity: 1, plateSize: 'full' }],
      },
    });

    const payRes = await invokeApp(app, {
      method: 'GET',
      path: '/api/v1/admin/payments?brandSlug=tbh',
      headers: { Authorization: 'Bearer user-tbh-admin' },
    });
    assert.equal(payRes.status, 200);
    assert.equal(payRes.json.data.configs[0].public_key_id, 'rzp_test_tbh');
    assert.equal(payRes.json.data.configs[0].keySecret, undefined);

    const salesRes = await invokeApp(app, {
      method: 'GET',
      path: '/api/v1/admin/reports/sales?brandSlug=tbh',
      headers: { Authorization: 'Bearer user-tbh-admin' },
    });
    assert.equal(salesRes.status, 200);
    assert.equal(salesRes.json.data.summary.totalOrders, 1);
    assert.equal(salesRes.json.data.byBrand.length, 1);
    assert.equal(salesRes.json.data.byDate.length, 1);

    const staffRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/admin/staff',
      headers: { Authorization: 'Bearer user-tbh-outlet-a' },
      body: {
        brandSlug: 'tbh',
        outletId: '30000000-0000-0000-0000-000000000001',
        fullName: 'Imran Chef',
        designation: 'Tandoor Master',
        shiftLabel: 'Evening',
      },
    });
    assert.equal(staffRes.status, 201);
  });
});
