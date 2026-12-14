const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const http = require('http');
const { Readable, PassThrough } = require('stream');

process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';
process.env.PRINTER_API_KEY = 'test-printer-secret-key';
process.env.RAZORPAY_KEY_ID_TBH = 'rzp_test_tbh';
process.env.RAZORPAY_KEY_SECRET_TBH = 'tbh_secret_123';
process.env.RAZORPAY_WEBHOOK_SECRET_TBH = 'tbh_webhook_secret_123';

const { createApp } = require('../app');
const { configurePrinterSocket } = require('../services/socketService');
const { Server } = require('socket.io');
const { InMemoryPlatformRepository } = require('./inMemoryRepository');
const { computeRazorpayPaymentHmac } = require('../utils/crypto');
const { transformMongoOrderToPostgresRecords } = require('../scripts/migrateMongoToSupabase');

function invokeApp(app, { method = 'GET', path, headers = {}, body = null, rawText = null }) {
  return new Promise((resolve, reject) => {
    const payloadStr =
      rawText !== null ? rawText : body !== null ? JSON.stringify(body) : null;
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
      setHeader(name, value) {
        resHeaders[name.toLowerCase()] = value;
      },
      getHeader(name) {
        return resHeaders[name.toLowerCase()];
      },
      removeHeader(name) {
        delete resHeaders[name.toLowerCase()];
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      writeHead(code, hdrs = {}) {
        this.statusCode = code;
        for (const [k, v] of Object.entries(hdrs)) {
          resHeaders[k.toLowerCase()] = v;
        }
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
        try {
          json = rawOut ? JSON.parse(rawOut) : null;
        } catch {
          json = rawOut;
        }
        resolve({ status: this.statusCode, json, headers: resHeaders });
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

describe('Phase 3 Centralized Multi-Brand Express Backend Suite', () => {
  let repo;
  let app;
  let emittedSocketEvents;
  let sentEmails;

  beforeEach(() => {
    repo = new InMemoryPlatformRepository();
    emittedSocketEvents = [];
    sentEmails = [];

    const fakeIo = {
      to(room) {
        return {
          to(room2) {
            return {
              emit(event, payload) {
                emittedSocketEvents.push({ rooms: [room, room2], event, payload });
              },
            };
          },
        };
      },
    };

    const razorpayFactory = (brandSlug) => ({
      keyId: `rzp_test_${brandSlug}`,
      keySecret: 'tbh_secret_123',
      webhookSecret: 'tbh_webhook_secret_123',
      client: {
        orders: {
          create: async ({ amount, currency }) => ({
            id: `order_rzp_${Date.now()}`,
            amount,
            currency,
          }),
        },
      },
    });

    const verifyJwt = async (token) => {
      if (token.startsWith('user-')) return { id: token };
      return null;
    };

    const emailSender = async (orderPayload) => {
      sentEmails.push(orderPayload);
      return { sent: true };
    };

    ({ app } = createApp({
      repository: repo,
      verifyJwt,
      razorpayFactory,
      emailSender,
      getIo: () => fakeIo,
    }));
  });

  async function request(path, { method = 'GET', body = null, headers = {}, rawText = null } = {}) {
    return invokeApp(app, { method, path, headers, body, rawText });
  }

  it('1 & 10. TBH order creation preserves legacy API and enforces server-side price calculation', async () => {
    // Client sends 2x Half Awadhi Mutton Biryani (server price = ₹220 x 2 = ₹440 = 44000 paise)
    const createRes = await request('/api/orders/create', {
      method: 'POST',
      body: { items: [{ itemName: 'Awadhi Mutton Biryani', quantity: 2, plateSize: 'half', price: 1 }] },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.json.success, true);
    assert.equal(createRes.json.order.amount, 44000);
  });

  it('2 & 5. Payment verification succeeds with valid HMAC, dispatches printer/email once, and deduplicates repeat callbacks', async () => {
    const rzpOrderId = 'order_rzp_ok_1';
    const rzpPayId = 'pay_rzp_ok_1';
    const sig = computeRazorpayPaymentHmac(rzpOrderId, rzpPayId, 'tbh_secret_123');

    // Attempt with tampered client price=1 & total=1; server MUST calculate ₹220
    const verify1 = await request('/api/orders/verify', {
      method: 'POST',
      body: {
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: rzpPayId,
        razorpay_signature: sig,
        customerName: 'Aamir Nawab',
        phone: '9919121513',
        email: 'patron@test.com',
        takeawayTime: '8:00 PM',
        note: 'Less spicy',
        items: [{ itemName: 'Awadhi Mutton Biryani', quantity: 1, plateSize: 'half', price: 1 }],
        subtotal: 1,
        gst: 0,
        total: 1,
      },
    });
    assert.equal(verify1.status, 200);
    assert.equal(verify1.json.success, true);
    assert.match(verify1.json.orderId, /^TBH-\d{4}$/);
    assert.ok(verify1.json.orderToken);

    // Saved order MUST reflect ₹220 (22000 paise), NOT tampered ₹1!
    const saved = await repo.getOrderByNumber(verify1.json.orderId);
    assert.equal(saved.total_paise, 22000);
    assert.equal(saved.order_items[0].unit_price_paise, 22000);
    assert.equal(emittedSocketEvents.length, 1);
    assert.deepEqual(emittedSocketEvents[0].rooms, [
      'outlet:30000000-0000-0000-0000-000000000001',
      'printer:default',
    ]);
    assert.equal(sentEmails.length, 1);

    // Duplicate callback replay -> idempotent, zero extra orders/prints/emails
    const verify2 = await request('/api/orders/verify', {
      method: 'POST',
      body: {
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: rzpPayId,
        razorpay_signature: sig,
        customerName: 'Aamir Nawab',
        phone: '9919121513',
        takeawayTime: '8:00 PM',
        items: [{ itemName: 'Awadhi Mutton Biryani', quantity: 1, plateSize: 'half', price: 1 }],
        subtotal: 1,
        gst: 0,
        total: 1,
      },
    });
    assert.equal(verify2.status, 200);
    assert.equal(verify2.json.orderId, verify1.json.orderId);
    assert.equal(repo.orders.length, 1);
    assert.equal(repo.printerJobs.length, 1);
  });

  it('4. Invalid payment signature is rejected and never creates an order or printer job', async () => {
    const res = await request('/api/orders/verify', {
      method: 'POST',
      body: {
        razorpay_order_id: 'order_bad',
        razorpay_payment_id: 'pay_bad',
        razorpay_signature: 'deadbeef00000000000000000000000000000000000000000000000000000000',
        customerName: 'Mallory',
        phone: '9919121513',
        takeawayTime: '8:00 PM',
        items: [{ itemName: 'Awadhi Mutton Biryani', quantity: 1, plateSize: 'half', price: 220 }],
        subtotal: 220,
        gst: 0,
        total: 220,
      },
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.success, false);
    assert.equal(repo.orders.length, 0);
    assert.equal(repo.printerJobs.length, 0);
  });

  it('3 & 5b. Razorpay raw-body webhook handles payment failure, blocks bad signature, and deduplicates events', async () => {
    // Create pending v1 order via customer JWT
    const createOrderRes = await request('/api/v1/orders', {
      method: 'POST',
      headers: { Authorization: 'Bearer user-cust-1' },
      body: {
        brandSlug: 'tbh',
        outletId: '30000000-0000-0000-0000-000000000001',
        idempotencyKey: 'chk-fail-webhook-001',
        paymentMethod: 'razorpay',
        customerName: 'Cust One',
        customerPhone: '+919900000001',
        fulfillmentType: 'takeaway',
        items: [{ productId: '50000000-0000-0000-0000-000000000001', quantity: 1, plateSize: 'half' }],
      },
    });
    assert.equal(createOrderRes.status, 201);
    const rzpOrderId = createOrderRes.json.data.razorpay.orderId;

    // Raw webhook failure payload
    const webhookBody = JSON.stringify({
      event: 'payment.failed',
      payload: { payment: { entity: { id: 'pay_failed_1', order_id: rzpOrderId } } },
    });
    const validSig = crypto
      .createHmac('sha256', 'tbh_webhook_secret_123')
      .update(Buffer.from(webhookBody, 'utf8'))
      .digest('hex');

    // Tampered signature -> 401
    const badWebhook = await request('/api/v1/payments/razorpay/webhook/tbh', {
      method: 'POST',
      headers: { 'x-razorpay-signature': 'wrong_signature' },
      rawText: webhookBody,
    });
    assert.equal(badWebhook.status, 401);

    // Valid webhook -> marks failed and emits ZERO printer jobs
    const okWebhook = await request('/api/v1/payments/razorpay/webhook/tbh', {
      method: 'POST',
      headers: {
        'x-razorpay-signature': validSig,
        'x-razorpay-event-id': 'evt_fail_1',
      },
      rawText: webhookBody,
    });
    assert.equal(okWebhook.status, 200);
    const order = await repo.getOrderByNumber(createOrderRes.json.data.order.order_number);
    assert.equal(order.payment_status, 'failed');
    assert.equal(repo.printerJobs.length, 0);

    // Duplicate webhook -> detected
    const dupWebhook = await request('/api/v1/payments/razorpay/webhook/tbh', {
      method: 'POST',
      headers: {
        'x-razorpay-signature': validSig,
        'x-razorpay-event-id': 'evt_fail_1',
      },
      rawText: webhookBody,
    });
    assert.equal(dupWebhook.status, 200);
    assert.equal(dupWebhook.json.data.duplicate, true);
  });

  it('6. Authenticated printer endpoints and outlet room scoping enforce API keys and outlet isolation', async () => {
    const rzpOrderId = 'order_rzp_prt_1';
    const rzpPayId = 'pay_rzp_prt_1';
    const sig = computeRazorpayPaymentHmac(rzpOrderId, rzpPayId, 'tbh_secret_123');
    const verified = await request('/api/orders/verify', {
      method: 'POST',
      body: {
        razorpay_order_id: rzpOrderId,
        razorpay_payment_id: rzpPayId,
        razorpay_signature: sig,
        customerName: 'Print Guest',
        phone: '9919121513',
        takeawayTime: '8:30 PM',
        items: [{ itemName: 'Awadhi Mutton Biryani', quantity: 1, plateSize: 'half', price: 220 }],
      },
    });

    // Missing API key -> 401
    const unauth = await request('/api/v1/printer/unprinted');
    assert.equal(unauth.status, 401);

    // Wrong outlet printer gets 0 jobs; Outlet A printer gets 1 job
    const wrongOutlet = await request('/api/v1/printer/unprinted', {
      headers: {
        'x-printer-api-key': 'test-printer-secret-key',
        'x-printer-outlet-ids': '30000000-0000-0000-0000-000000000002',
      },
    });
    assert.equal(wrongOutlet.status, 200);
    assert.equal(wrongOutlet.json.data.count, 0);

    const outletA = await request('/api/v1/printer/unprinted', {
      headers: {
        'x-printer-api-key': 'test-printer-secret-key',
        'x-printer-outlet-ids': '30000000-0000-0000-0000-000000000001',
      },
    });
    assert.equal(outletA.json.data.count, 1);

    // Wrong outlet printer cannot mark Outlet A order printed -> 403
    const forbiddenMark = await request('/api/v1/printer/mark-printed', {
      method: 'POST',
      headers: {
        'x-printer-api-key': 'test-printer-secret-key',
        'x-printer-outlet-ids': '30000000-0000-0000-0000-000000000002',
      },
      body: { orderId: verified.json.orderId },
    });
    assert.equal(forbiddenMark.status, 403);

    // Outlet A marks printed cleanly
    const okMark = await request('/api/orders/mark-printed', {
      method: 'POST',
      headers: {
        'x-printer-api-key': 'test-printer-secret-key',
        'x-printer-outlet-ids': '30000000-0000-0000-0000-000000000001',
      },
      body: { orderId: verified.json.orderId },
    });
    assert.equal(okMark.status, 200);
    assert.equal(repo.printerJobs[0].status, 'printed');

    // Verify Socket.IO handshake middleware rejects missing/invalid keys
    const mockHttp = http.createServer();
    const io = new Server(mockHttp);
    configurePrinterSocket(io);
    const mw = io._nsps.get('/')._fns[0];
    let errResult = null;
    mw({ handshake: { auth: {}, headers: {} }, data: {}, join() {} }, (e) => { errResult = e; });
    assert.ok(errResult instanceof Error);
    io.close();
  });

  it('7. Order lookup verifies ownership / orderToken and redacts secrets', async () => {
    const createRes = await request('/api/v1/orders', {
      method: 'POST',
      headers: { Authorization: 'Bearer user-cust-1' },
      body: {
        brandSlug: 'tbh',
        outletId: '30000000-0000-0000-0000-000000000001',
        idempotencyKey: 'chk-lookup-001',
        paymentMethod: 'cod',
        customerName: 'Cust One',
        customerPhone: '+919900000001',
        items: [{ productId: '50000000-0000-0000-0000-000000000001', quantity: 1, plateSize: 'full' }],
      },
    });
    const orderNum = createRes.json.data.order.order_number;

    // Another customer denied -> 403
    const otherCust = await request(`/api/v1/orders/${orderNum}`, {
      headers: { Authorization: 'Bearer user-cust-2' },
    });
    assert.equal(otherCust.status, 403);

    // Owner succeeds cleanly with order_token redacted
    const ownerRes = await request(`/api/v1/orders/${orderNum}`, {
      headers: { Authorization: 'Bearer user-cust-1' },
    });
    assert.equal(ownerRes.status, 200);
    assert.equal(ownerRes.json.data.order_token, undefined);
  });

  it('8 & 9. Brand isolation and Outlet isolation reject unauthorized admins server-side', async () => {
    const createRes = await request('/api/v1/orders', {
      method: 'POST',
      headers: { Authorization: 'Bearer user-cust-1' },
      body: {
        brandSlug: 'tbh',
        outletId: '30000000-0000-0000-0000-000000000001',
        idempotencyKey: 'chk-iso-001',
        paymentMethod: 'cod',
        customerName: 'Cust One',
        customerPhone: '+919900000001',
        items: [{ productId: '50000000-0000-0000-0000-000000000001', quantity: 1, plateSize: 'full' }],
      },
    });
    const tbhOrderId = createRes.json.data.order.id;

    // Bawaal Brand Admin denied TBH admin orders -> 403
    const bawaalReadsTbh = await request('/api/v1/admin/orders?brandSlug=tbh', {
      headers: { Authorization: 'Bearer user-bawaal-admin' },
    });
    assert.equal(bawaalReadsTbh.status, 403);

    // TBH Outlet A Manager cannot read TBH Outlet B orders -> 403
    const outletAReadsB = await request(
      '/api/v1/admin/orders?brandSlug=tbh&outletId=30000000-0000-0000-0000-000000000002',
      { headers: { Authorization: 'Bearer user-tbh-outlet-a' } }
    );
    assert.equal(outletAReadsB.status, 403);

    // Bawaal product in TBH quote rejected
    const crossProdQuote = await request('/api/v1/cart/quote', {
      method: 'POST',
      body: {
        brandSlug: 'tbh',
        outletId: '30000000-0000-0000-0000-000000000001',
        items: [{ productId: '50000000-0000-0000-0000-000000000002', quantity: 1 }],
      },
    });
    assert.equal(crossProdQuote.status, 400);

    // Outlet A manager CAN transition Outlet A order, Bawaal admin CANNOT
    const bwlTrans = await request(`/api/v1/admin/orders/${tbhOrderId}/transition`, {
      method: 'POST',
      headers: { Authorization: 'Bearer user-bawaal-admin' },
      body: { nextStatus: 'preparing' },
    });
    assert.equal(bwlTrans.status, 403);

    const tbhTrans = await request(`/api/v1/admin/orders/${tbhOrderId}/transition`, {
      method: 'POST',
      headers: { Authorization: 'Bearer user-tbh-outlet-a' },
      body: { nextStatus: 'preparing', note: 'Cooking handi' },
    });
    assert.equal(tbhTrans.status, 200);
    assert.equal(tbhTrans.json.data.status, 'preparing');
  });

  it('11. Global Offer eligibility validates outlet exclusions, caps, and expired status server-side', async () => {
    // Valid TBH Outlet A quote with TBH20 (20% off ₹420 = ₹84 < ₹100 cap -> discount 8400 paise)
    const okQuote = await request('/api/v1/cart/quote', {
      method: 'POST',
      body: {
        brandSlug: 'tbh',
        outletId: '30000000-0000-0000-0000-000000000001',
        couponCode: 'TBH20',
        fulfillmentType: 'takeaway',
        items: [{ productId: '50000000-0000-0000-0000-000000000001', quantity: 1, plateSize: 'full' }],
      },
    });
    assert.equal(okQuote.status, 200);
    assert.equal(okQuote.json.data.discountPaise, 8400);
    assert.equal(okQuote.json.data.totalPaise, 33600);

    // Excluded Outlet B -> 400 OFFER_INELIGIBLE
    const excludedOutletQuote = await request('/api/v1/cart/quote', {
      method: 'POST',
      body: {
        brandSlug: 'tbh',
        outletId: '30000000-0000-0000-0000-000000000002',
        couponCode: 'TBH20',
        items: [{ productId: '50000000-0000-0000-0000-000000000001', quantity: 1, plateSize: 'full' }],
      },
    });
    assert.equal(excludedOutletQuote.status, 400);
    assert.equal(excludedOutletQuote.json.error.code, 'OFFER_INELIGIBLE');

    // Expired coupon -> 400 OFFER_INELIGIBLE
    const expiredQuote = await request('/api/v1/cart/quote', {
      method: 'POST',
      body: {
        brandSlug: 'tbh',
        outletId: '30000000-0000-0000-0000-000000000001',
        couponCode: 'EXPIRED50',
        items: [{ productId: '50000000-0000-0000-0000-000000000001', quantity: 1, plateSize: 'full' }],
      },
    });
    assert.equal(expiredQuote.status, 400);
  });

  it('12. MongoDB-to-PostgreSQL migration transform preserves IDs, historical prices, tokens & print state', () => {
    const sampleMongoDoc = {
      orderId: 'TBH-0042',
      orderToken: '11111111-2222-4333-8444-555555555555',
      razorpayOrderId: 'order_mongo_42',
      paymentId: 'pay_mongo_42',
      signature: 'sig_legacy_hex',
      customerName: 'Legacy Patron',
      phone: '9919121513',
      email: 'legacy@example.com',
      takeawayTime: '7:30 PM',
      note: 'Extra raita',
      items: [{ itemName: 'Awadhi Mutton Biryani', quantity: 2, price: 220, plateSize: 'half' }],
      subtotal: 440,
      gst: 0,
      total: 440,
      paid: true,
      printed: true,
      createdAt: new Date('2026-10-01T12:00:00Z'),
      updatedAt: new Date('2026-10-01T12:02:00Z'),
    };

    const pg = transformMongoOrderToPostgresRecords(sampleMongoDoc, {
      brandId: '20000000-0000-0000-0000-000000000001',
      outletId: '30000000-0000-0000-0000-000000000001',
    });

    assert.equal(pg.orderRecord.order_number, 'TBH-0042');
    assert.equal(pg.orderRecord.order_token, '11111111-2222-4333-8444-555555555555');
    assert.equal(pg.orderRecord.total_paise, 44000);
    assert.equal(pg.itemRecords[0].unit_price_paise, 22000);
    assert.equal(pg.paymentRecord.provider_payment_id, 'pay_mongo_42');
    assert.equal(pg.printerJobRecord.status, 'printed');
    assert.equal(pg.printerJobRecord.printed_at, '2026-10-01T12:02:00.000Z');
  });
});
