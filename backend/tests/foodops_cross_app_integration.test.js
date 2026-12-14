const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { Readable, PassThrough } = require('stream');

process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.PRINTER_API_KEY = 'test-printer-secret-key';

const { createApp } = require('../app');
const { InMemoryPlatformRepository } = require('./inMemoryRepository');

function invokeApp(app, { method = 'GET', path, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const payloadStr = body !== null ? JSON.stringify(body) : null;
    const reqHeaders = {
      host: 'localhost:5001',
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
      setHeader(k, v) {
        resHeaders[k.toLowerCase()] = v;
      },
      getHeader(k) {
        return resHeaders[k.toLowerCase()];
      },
      removeHeader(k) {
        delete resHeaders[k.toLowerCase()];
      },
      writeHead(statusCode, hdrs) {
        this.statusCode = statusCode;
        if (hdrs) {
          for (const [k, v] of Object.entries(hdrs)) {
            this.setHeader(k, v);
          }
        }
        return this;
      },
      write(chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        return true;
      },
      end(chunk) {
        if (chunk) this.write(chunk);
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = null;
        }
        resolve({ status: this.statusCode, headers: resHeaders, text, json });
      },
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
      else resolve({ status: 404, headers: resHeaders, text: 'Not found', json: null });
    });
  });
}

describe('FoodOps Centralized Cross-Application Integration Test Suite', () => {
  let repo;
  let app;
  let verifyJwt;
  const createdOrderIds = [];

  beforeEach(() => {
    repo = new InMemoryPlatformRepository();
    repo.operators.set('user-crave-admin', {
      profile: { id: 'user-crave-admin', email: 'crave@test', full_name: 'Crave It Brand Admin' },
      customer: null,
      assignments: [{ is_active: true, brand_id: '20000000-0000-0000-0000-000000000003', outlet_id: null, roles: { code: 'brand_admin' } }],
      roleCodes: ['brand_admin'],
      permissions: ['orders:manage', 'menu:manage', 'inventory:manage', 'availability:manage', 'payments:view', 'analytics:view'],
      isSuperAdmin: false,
      hasGlobalBrandScope: false,
    });
    const userTokens = {
      'cust-token': { id: 'user-cust-1', phone: '+919900000001' },
      'super-token': { id: 'user-super', email: 'super@test' },
      'tbh-admin-token': { id: 'user-tbh-admin', email: 'tbh-admin@test' },
      'bawaal-admin-token': { id: 'user-bawaal-admin', email: 'bawaal@test' },
      'crave-admin-token': { id: 'user-crave-admin', email: 'crave@test' },
      'offer-mgr-token': { id: 'user-offer-mgr', email: 'offers@test' },
    };
    verifyJwt = async (tok) => userTokens[tok] || null;
    ({ app } = createApp({ repository: repo, verifyJwt }));
    createdOrderIds.length = 0;
  });

  afterEach(() => {
    // Clean up labelled test orders safely
    for (const orderId of createdOrderIds) {
      repo.orders = repo.orders.filter((o) => o.id !== orderId);
      repo.printerJobs = repo.printerJobs.filter((j) => j.order_id !== orderId);
    }
  });

  it('verifies /health, /api/health/database, and unconfigured fail-closed DB reporting', async () => {
    const h = await invokeApp(app, { path: '/health' });
    assert.equal(h.status, 200);
    assert.equal(h.json.status, 'ok');

    const dbRes = await invokeApp(app, { path: '/api/health/database' });
    assert.equal(dbRes.status, 200);
    assert.equal(dbRes.json.connected, true);
    assert.deepEqual(dbRes.json.brandSlugs, ['tbh', 'bawaal', 'crave-it']);

    const statusRes = await invokeApp(app, { path: '/api/integration/status' });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.json.data.brands.length, 3);

    // Real SupabaseRepository without SUPABASE_SERVICE_ROLE_KEY returns 503 cleanly (zero secrets)
    const { app: realUnconfiguredApp } = createApp();
    const unconfDb = await invokeApp(realUnconfiguredApp, { path: '/api/health/database' });
    assert.equal(unconfDb.status, 503);
    assert.equal(unconfDb.json.connected, false);
    assert.equal(unconfDb.json.configured, false);
  });

  it('executes full 9-step cross-brand lifecycle for TBH, Bawaal, and Crave It via one central API', async () => {
    // 1. Read all three brands from shared database
    const brandsRes = await invokeApp(app, { path: '/api/brands' });
    assert.equal(brandsRes.status, 200);
    assert.equal(brandsRes.json.data.length, 3);
    const brandSlugs = brandsRes.json.data.map((b) => b.slug);
    assert.deepEqual(brandSlugs, ['tbh', 'bawaal', 'crave-it']);

    const scenarios = [
      { slug: 'tbh', adminToken: 'tbh-admin-token', forbiddenTokens: ['bawaal-admin-token', 'crave-admin-token'] },
      { slug: 'bawaal', adminToken: 'bawaal-admin-token', forbiddenTokens: ['tbh-admin-token', 'crave-admin-token'] },
      { slug: 'crave-it', adminToken: 'crave-admin-token', forbiddenTokens: ['tbh-admin-token', 'bawaal-admin-token'] },
    ];

    for (const sc of scenarios) {
      // 2. Read brand outlets & menu data
      const outletsRes = await invokeApp(app, { path: `/api/brands/${sc.slug}/outlets` });
      assert.equal(outletsRes.status, 200);
      assert.ok(outletsRes.json.data.length >= 1, `Expected outlets for ${sc.slug}`);
      const outlet = outletsRes.json.data[0];

      const menuRes = await invokeApp(app, { path: `/api/brands/${sc.slug}/menu?outletId=${outlet.id}` });
      assert.equal(menuRes.status, 200);
      assert.ok(menuRes.json.data.products.length >= 1, `Expected menu products for ${sc.slug}`);
      const product = menuRes.json.data.products[0];
      const variant = product.variants[0];

      // 3. Create labelled test order via POST /api/orders
      const createRes = await invokeApp(app, {
        method: 'POST',
        path: '/api/orders',
        headers: { Authorization: 'Bearer cust-token' },
        body: {
          brandSlug: sc.slug,
          outletId: outlet.id,
          idempotencyKey: `TEST-FOODOPS-${sc.slug}-${Date.now()}`,
          fulfillmentType: 'delivery',
          paymentMethod: 'cod',
          customerName: `FoodOps Test ${sc.slug}`,
          customerPhone: '9999999999',
          deliveryAddress: { label: 'Home', addressLine: 'Test Staging Addr', city: 'Lucknow', pincode: '226012' },
          items: [{ productId: product.id, variantId: variant.id, quantity: 1 }],
        },
      });
      assert.equal(createRes.status, 201, `Order create failed for ${sc.slug}: ${createRes.text}`);
      const order = createRes.json.data.order;
      createdOrderIds.push(order.id);
      assert.equal(order.status, 'confirmed');

      // 4. Verify test order is visible in Admin API for that brand only
      const adminListRes = await invokeApp(app, {
        path: `/api/v1/admin/orders?brandSlug=${sc.slug}`,
        headers: { Authorization: `Bearer ${sc.adminToken}` },
      });
      assert.equal(adminListRes.status, 200);
      assert.ok(adminListRes.json.data.some((o) => o.id === order.id));

      // 5. Verify cross-brand admin tokens are BLOCKED (403)
      for (const badToken of sc.forbiddenTokens) {
        const crossRead = await invokeApp(app, {
          path: `/api/v1/admin/orders?brandSlug=${sc.slug}`,
          headers: { Authorization: `Bearer ${badToken}` },
        });
        assert.equal(crossRead.status, 403);

        const crossMutate = await invokeApp(app, {
          method: 'POST',
          path: `/api/v1/admin/orders/${order.id}/transition`,
          headers: { Authorization: `Bearer ${badToken}` },
          body: { nextStatus: 'preparing', note: 'Cross-brand spoof' },
        });
        assert.equal(crossMutate.status, 403);
      }

      // 6. Update test order status via Admin API
      const transitionRes = await invokeApp(app, {
        method: 'POST',
        path: `/api/v1/admin/orders/${order.id}/transition`,
        headers: { Authorization: `Bearer ${sc.adminToken}` },
        body: { nextStatus: 'preparing', note: 'FoodOps integration test step' },
      });
      assert.equal(transitionRes.status, 200);
      assert.equal(transitionRes.json.data.status, 'preparing');

      // 7. Verify updated status is visible through customer-facing API (GET /api/orders)
      const custHistoryRes = await invokeApp(app, {
        path: '/api/orders',
        headers: { Authorization: 'Bearer cust-token' },
      });
      assert.equal(custHistoryRes.status, 200);
      const foundInCust = custHistoryRes.json.data.find((o) => o.id === order.id);
      assert.ok(foundInCust);
      assert.equal(foundInCust.status, 'preparing');
    }
  });

  it('enforces independent Global Offers targeting TBH + Crave It without leaking into Bawaal', async () => {
    const createOfferRes = await invokeApp(app, {
      method: 'POST',
      path: '/api/v1/offers',
      headers: { Authorization: 'Bearer offer-mgr-token' },
      body: {
        internalCode: 'DEMO_TBH_CRV_ONLY',
        name: 'TBH + Crave It Demo Offer',
        description: 'Excludes Bawaal Food',
        offerType: 'brand_campaign',
        status: 'active',
        brandScopeMode: 'specific',
        brandIds: [
          '20000000-0000-0000-0000-000000000001',
          '20000000-0000-0000-0000-000000000003',
        ],
        outletScopeMode: 'all_of_selected_brands',
        productScopeMode: 'all',
        discountKind: 'flat',
        flatAmountPaise: 5000,
        minOrderPaise: 10000,
        startDate: '2026-01-01',
        endDate: '2027-12-31',
      },
    });
    assert.equal(createOfferRes.status, 201);

    const [tbhOffers, bwlOffers, crvOffers] = await Promise.all([
      invokeApp(app, { path: '/api/v1/offers/applicable?brandSlug=tbh' }),
      invokeApp(app, { path: '/api/v1/offers/applicable?brandSlug=bawaal' }),
      invokeApp(app, { path: '/api/v1/offers/applicable?brandSlug=crave-it' }),
    ]);

    assert.ok(tbhOffers.json.data.some((o) => o.internal_code === 'DEMO_TBH_CRV_ONLY'));
    assert.ok(!bwlOffers.json.data.some((o) => o.internal_code === 'DEMO_TBH_CRV_ONLY'));
    assert.ok(crvOffers.json.data.some((o) => o.internal_code === 'DEMO_TBH_CRV_ONLY'));

    // Cleanup test offer
    repo.offers = repo.offers.filter((o) => o.internal_code !== 'DEMO_TBH_CRV_ONLY');
  });
});
