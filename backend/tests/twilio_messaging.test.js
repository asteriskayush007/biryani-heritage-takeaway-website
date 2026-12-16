process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';

const assert = require('node:assert/strict');
const { PassThrough, Readable } = require('node:stream');
const { describe, test } = require('node:test');

const { createApp } = require('../app');
const { InMemoryPlatformRepository } = require('./inMemoryRepository');
const {
  ORDER_NOTIFICATION_EVENTS,
  TwilioMessagingService,
} = require('../services/twilioService');

function invokeApp(app, { method = 'GET', urlPath, headers = {}, body = null }) {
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

    req.url = urlPath;
    req.originalUrl = urlPath;
    req.method = method;
    req.headers = reqHeaders;
    req.connection = mockSocket;
    req.socket = mockSocket;

    const chunks = [];
    const res = {
      statusCode: 200,
      headers: {},
      locals: {},
      status(code) {
        this.statusCode = code;
        return this;
      },
      setHeader(name, value) {
        this.headers[name.toLowerCase()] = value;
      },
      getHeader(name) {
        return this.headers[name.toLowerCase()];
      },
      removeHeader(name) {
        delete this.headers[name.toLowerCase()];
      },
      writeHead(code, hdrs = {}) {
        this.statusCode = code;
        for (const [k, v] of Object.entries(hdrs)) {
          this.setHeader(k, v);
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
          json = JSON.parse(text);
        } catch {
          json = null;
        }
        resolve({ status: this.statusCode, headers: this.headers, text, json });
      },
    };

    app.handle(req, res, reject);
  });
}

function makeFakeEnv(overrides = {}) {
  return {
    accountSid: 'AC00000000000000000000000000000000',
    apiKey: 'SK00000000000000000000000000000000',
    apiSecret: 'unit_test_secret_value_never_leaked',
    authToken: '',
    messagingServiceSid: '',
    fromNumber: '+15005550006',
    ...overrides,
  };
}

describe('FoodOps Twilio Programmable Messaging Service & Multi-Brand Isolation', () => {
  test('1. Missing credentials returns TWILIO_CREDENTIALS_MISSING without calling Twilio API', async () => {
    let called = false;
    const svc = new TwilioMessagingService({
      envReader: () =>
        makeFakeEnv({
          accountSid: '',
          apiKey: '',
          apiSecret: '',
        }),
      fetchImpl: async () => {
        called = true;
        return { ok: true, status: 201, json: async () => ({}) };
      },
    });

    const result = await svc.sendSms({
      to: '9876543210',
      body: 'Test',
      brandSlug: 'tbh',
    });

    assert.equal(called, false);
    assert.equal(result.sent, false);
    assert.equal(result.skipped, true);
    assert.equal(result.reason, 'TWILIO_CREDENTIALS_MISSING');

    const status = svc.getPublicStatus();
    assert.equal(status.configured, false);
    assert.equal(status.credentialsConfigured, false);
    assert.match(status.error, /credentials missing/i);
  });

  test('2. Missing both MessagingServiceSid and FromNumber fails safely without faking SID', async () => {
    let called = false;
    const svc = new TwilioMessagingService({
      envReader: () =>
        makeFakeEnv({
          messagingServiceSid: '',
          fromNumber: '',
        }),
      fetchImpl: async () => {
        called = true;
        return { ok: true, status: 201, json: async () => ({}) };
      },
    });

    const result = await svc.sendSms({
      to: '+919876543210',
      body: 'Test',
      brandSlug: 'tbh',
    });

    assert.equal(called, false);
    assert.equal(result.sent, false);
    assert.equal(result.reason, 'TWILIO_SENDER_MISSING');
    assert.equal(svc.getPublicStatus().senderMode, 'missing');
    assert.equal(svc.getPublicStatus().messagingServiceSidMasked, null);
  });

  test('3. Successful SMS submission uses FromNumber fallback and MessagingServiceSid when configured', async () => {
    const requests = [];
    const mockFetch = async (url, init) => {
      requests.push({ url, init });
      return {
        ok: true,
        status: 201,
        json: async () => ({ sid: 'SM00000000000000000000000000000001', status: 'queued' }),
      };
    };

    // Case A: Direct From Number fallback (MessagingServiceSid unset)
    const directSvc = new TwilioMessagingService({
      envReader: () => makeFakeEnv(),
      fetchImpl: mockFetch,
    });
    const resDirect = await directSvc.sendSms({
      to: '9876543210',
      body: 'TBH order test',
      brandSlug: 'tbh',
    });

    assert.equal(resDirect.sent, true);
    assert.equal(resDirect.senderMode, 'from_number');
    assert.equal(resDirect.sid, 'SM00000000000000000000000000000001');
    const bodyA = new URLSearchParams(requests[0].init.body);
    assert.equal(bodyA.get('From'), '+15005550006');
    assert.equal(bodyA.get('To'), '+919876543210');
    assert.equal(bodyA.get('MessagingServiceSid'), null);
    assert.ok(requests[0].init.headers.Authorization.startsWith('Basic '));

    // Case B: Messaging Service SID active
    const mgSvc = new TwilioMessagingService({
      envReader: () =>
        makeFakeEnv({
          messagingServiceSid: 'MG11111111111111111111111111111111',
        }),
      fetchImpl: mockFetch,
    });
    const resMg = await mgSvc.sendSms({
      to: '+919876543210',
      body: 'Crave It order test',
      brandSlug: 'crave-it',
    });
    assert.equal(resMg.sent, true);
    assert.equal(resMg.senderMode, 'messaging_service');
    const bodyB = new URLSearchParams(requests[1].init.body);
    assert.equal(bodyB.get('MessagingServiceSid'), 'MG11111111111111111111111111111111');
    assert.equal(bodyB.get('From'), null);
  });

  test('4. Failed Twilio HTTP response returns structured error without exposing secrets or throwing', async () => {
    const svc = new TwilioMessagingService({
      envReader: () => makeFakeEnv(),
      fetchImpl: async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          code: 21211,
          message: "The 'To' number +91000 is not a valid phone number.",
        }),
      }),
    });

    const result = await svc.notifyOrderPlaced({
      order: {
        order_number: 'BWL-0042',
        total_paise: 32000,
        address_snapshot: { recipientPhone: '+919876543210' },
      },
      brand: { slug: 'bawaal', name: 'The Bawaal Food' },
    });

    assert.equal(result.sent, false);
    assert.equal(result.reason, 'TWILIO_21211');
    assert.equal(result.brandSlug, 'bawaal');
    assert.match(svc.getPublicStatus().error, /not a valid phone number/i);
    assert.equal(JSON.stringify(svc.getPublicStatus()).includes('unit_test_secret'), false);
  });

  test('5. All 7 order lifecycle events format brand-isolated copy across TBH, Bawaal, and Crave It', async () => {
    const dispatched = [];
    const svc = new TwilioMessagingService({
      envReader: () => makeFakeEnv(),
      fetchImpl: async (_url, init) => {
        dispatched.push(new URLSearchParams(init.body));
        return {
          ok: true,
          status: 201,
          json: async () => ({ sid: `SM_${dispatched.length}`, status: 'queued' }),
        };
      },
    });

    const brands = [
      { slug: 'tbh', expectedLabel: 'The Biryani Heritage (TBH)', forbidden: ['The Bawaal Food', 'Crave It'] },
      { slug: 'bawaal', expectedLabel: 'The Bawaal Food', forbidden: ['The Biryani Heritage', 'Crave It'] },
      { slug: 'crave-it', expectedLabel: 'Crave It', forbidden: ['The Biryani Heritage', 'The Bawaal Food'] },
    ];

    for (const b of brands) {
      for (const evt of ORDER_NOTIFICATION_EVENTS) {
        const res = await svc.notifyOrderEvent({
          event: evt,
          order: {
            order_number: `${b.slug.toUpperCase()}-1001`,
            total_paise: 45000,
            fulfillment_type: 'delivery',
            address_snapshot: { recipientPhone: '9876543210' },
          },
          brand: { slug: b.slug, name: b.expectedLabel },
        });
        assert.equal(res.sent, true);
        assert.equal(res.brandSlug, b.slug);
        assert.ok(res.body.includes(b.expectedLabel), `Expected ${b.expectedLabel} in "${res.body}"`);
        for (const other of b.forbidden) {
          assert.equal(res.body.includes(other), false, `Found leaked brand ${other} in ${b.slug}`);
        }
      }
    }

    assert.equal(dispatched.length, brands.length * 7);
  });

  test('6. OrderService hooks fire order_placed -> order_confirmed -> preparing -> ready -> dispatched -> delivered cleanly without real SMS', async () => {
    const eventsSeen = [];
    const repo = new InMemoryPlatformRepository();
    const svc = new TwilioMessagingService({
      envReader: () => makeFakeEnv(),
      fetchImpl: async (_url, init) => {
        const p = new URLSearchParams(init.body);
        eventsSeen.push(p.get('Body'));
        return { ok: true, status: 201, json: async () => ({ sid: `SM_OR_${eventsSeen.length}`, status: 'queued' }) };
      },
    });

    const { orderService } = createApp({
      repository: repo,
      messagingService: svc,
      verifyJwt: async (tok) => {
        if (tok === 'super') return { id: 'user-super', email: 'super@test' };
        throw new Error('bad token');
      },
    });

    const brand = await repo.getBrandBySlugOrId('tbh');
    const outlets = await repo.listOutlets({ brandId: brand.id });
    const outlet = outlets[0];
    const menu = await repo.getBrandMenuHydrated(brand.id, outlet.id);
    const product = menu.products[0];

    const created = await orderService.createVerifiedOrder({
      brand,
      outlet,
      customer: null,
      allowGuest: true,
      input: {
        idempotencyKey: 'twilio-lifecycle-test-001',
        paymentMethod: 'cod',
        fulfillmentType: 'delivery',
        customerName: 'Aarav',
        customerPhone: '9876543210',
        items: [{ productId: product.id, quantity: 1 }],
      },
    });

    await orderService.transitionOrderStatus({
      orderId: created.order.id,
      nextStatus: 'preparing',
      actorUserId: 'user-super',
      actorRole: 'super_admin',
    });
    await orderService.transitionOrderStatus({
      orderId: created.order.id,
      nextStatus: 'ready',
      actorUserId: 'user-super',
      actorRole: 'super_admin',
    });
    await orderService.transitionOrderStatus({
      orderId: created.order.id,
      nextStatus: 'out_for_delivery',
      actorUserId: 'user-super',
      actorRole: 'super_admin',
    });
    await orderService.transitionOrderStatus({
      orderId: created.order.id,
      nextStatus: 'delivered',
      actorUserId: 'user-super',
      actorRole: 'super_admin',
    });

    // Give async fire-and-forget notify hooks a tick to flush
    await new Promise((r) => setTimeout(r, 20));

    assert.equal(eventsSeen.length, 5);
    assert.match(eventsSeen[0], /The Biryani Heritage \(TBH\).*placed/);
    assert.match(eventsSeen[1], /started preparing/);
    assert.match(eventsSeen[2], /packed and ready/);
    assert.match(eventsSeen[3], /dispatched and is out for delivery/);
    assert.match(eventsSeen[4], /has been delivered/);
  });

  test('7. Admin endpoints expose masked Twilio status, enforce RBAC, update lastTestResult in dry-run mode, and never leak secrets', async () => {
    const repo = new InMemoryPlatformRepository();
    const svc = new TwilioMessagingService({
      envReader: () => makeFakeEnv(),
      fetchImpl: async () => {
        throw new Error('fetch must not run on dry-run diagnostic test');
      },
    });

    const { app } = createApp({
      repository: repo,
      messagingService: svc,
      verifyJwt: async (tok) => {
        if (tok === 'super') return { id: 'user-super', email: 'super@test' };
        if (tok === 'kitchen') return { id: 'user-kitchen-a', email: 'kitchen@test' };
        throw new Error('bad token');
      },
    });

    // Unauthorized role blocked from /api/v1/notifications/twilio/test
    const forbidden = await invokeApp(app, {
      method: 'POST',
      urlPath: '/api/v1/notifications/twilio/test',
      headers: { Authorization: 'Bearer kitchen' },
      body: { brandSlug: 'crave-it', event: 'order_ready' },
    });
    assert.equal(forbidden.status, 403);

    // Super admin runs safe dry-run diagnostic
    const testRes = await invokeApp(app, {
      method: 'POST',
      urlPath: '/api/v1/notifications/twilio/test',
      headers: { Authorization: 'Bearer super' },
      body: { brandSlug: 'crave-it', event: 'order_ready' },
    });
    assert.equal(testRes.status, 200);
    assert.equal(testRes.json.data.testResult.mode, 'dry_run');
    assert.equal(testRes.json.data.testResult.brandSlug, 'crave-it');
    assert.match(testRes.json.data.testResult.previewMessage, /^Crave It: Order #/);

    // Integration status shows masked metadata + lastTestResult and zero secrets
    const statusRes = await invokeApp(app, {
      method: 'GET',
      urlPath: '/api/integration/status',
    });
    assert.equal(statusRes.status, 200);
    const messaging = statusRes.json.data.messaging;
    assert.equal(messaging.configured, true);
    assert.equal(messaging.senderMode, 'from_number');
    assert.equal(messaging.fromNumberMasked, '+15******0006');
    assert.equal(messaging.messagingServiceSidConfigured, false);
    assert.equal(messaging.lastTestResult.brandSlug, 'crave-it');
    assert.equal(statusRes.text.includes('unit_test_secret_value_never_leaked'), false);
  });

  test('8. Free trial mode supports Account SID + Auth Token, empty MessagingServiceSid, missing trial sender block, and verified recipient guard', async () => {
    // Missing trial sender number fails closed with clear trial prompt
    const missingTrialSender = new TwilioMessagingService({
      envReader: () =>
        makeFakeEnv({
          apiKey: 'SK00000000000000000000000000000000',
          apiSecret: '',
          authToken: 'unit_test_auth_token_never_leaked',
          messagingServiceSid: '',
          fromNumber: '',
          trialMode: true,
          verifiedRecipients: ['+919999888877'],
        }),
    });
    const noSenderRes = await missingTrialSender.sendSms({
      to: '+919999888877',
      body: 'Trial test',
      brandSlug: 'tbh',
    });
    assert.equal(noSenderRes.sent, false);
    assert.equal(noSenderRes.reason, 'TWILIO_SENDER_MISSING');
    assert.match(noSenderRes.error, /trial sender number/i);
    assert.equal(missingTrialSender.getPublicStatus().authMode, 'auth_token');
    assert.equal(missingTrialSender.getPublicStatus().trialMode, true);

    // Confirmed trial sender + verified recipient succeeds using AccountSid:AuthToken Basic Auth
    const authHeaders = [];
    const trialSvc = new TwilioMessagingService({
      envReader: () =>
        makeFakeEnv({
          apiKey: '',
          apiSecret: '',
          authToken: 'unit_test_auth_token_never_leaked',
          messagingServiceSid: '',
          fromNumber: '+15005550006',
          trialMode: true,
          verifiedRecipients: ['+919999888877'],
        }),
      fetchImpl: async (_url, init) => {
        authHeaders.push(init.headers.Authorization);
        return { ok: true, status: 201, json: async () => ({ sid: 'SM_TRIAL_OK', status: 'queued' }) };
      },
    });

    // Unverified recipient blocked before Twilio HTTP request
    const blocked = await trialSvc.sendSms({
      to: '+919111111111',
      body: 'Should block unverified',
      brandSlug: 'tbh',
    });
    assert.equal(blocked.sent, false);
    assert.equal(blocked.reason, 'TWILIO_TRIAL_UNVERIFIED_RECIPIENT');
    assert.equal(authHeaders.length, 0);

    // Verified recipient succeeds with AccountSid:AuthToken
    const okRes = await trialSvc.sendSms({
      to: '+919999888877',
      body: 'The Biryani Heritage (TBH): Trial verified',
      brandSlug: 'tbh',
    });
    assert.equal(okRes.sent, true);
    assert.equal(okRes.senderMode, 'from_number');
    assert.equal(authHeaders.length, 1);
    const expectedBasic =
      'Basic ' +
      Buffer.from('AC00000000000000000000000000000000:unit_test_auth_token_never_leaked').toString(
        'base64'
      );
    assert.equal(authHeaders[0], expectedBasic);
  });

  test('9. Customer OTP request & verify normalize E.164 phones, use ephemeral auth client, and return 200 session without 500 error', async () => {
    const repo = new InMemoryPlatformRepository();
    const { getSupabaseAdmin } = require('../config/supabase');
    const seenPhones = [];
    let authFactoryCalls = 0;

    const { app } = createApp({
      repository: repo,
      authClientFactory: () => {
        authFactoryCalls += 1;
        return {
          auth: {
            signInWithOtp: async ({ phone }) => {
              seenPhones.push(`otp:${phone}`);
              return { data: {}, error: null };
            },
            verifyOtp: async ({ phone, token, type }) => {
              seenPhones.push(`verify:${phone}:${token}:${type}`);
              return {
                data: {
                  session: { access_token: 'cust_jwt_test', expires_in: 3600 },
                  user: { id: 'cust-auth-999', phone: phone.replace(/^\+/, '') },
                },
                error: null,
              };
            },
          },
        };
      },
    });

    const otpRes = await invokeApp(app, {
      method: 'POST',
      urlPath: '/api/v1/auth/customer/otp',
      body: { phone: '7905502290' },
    });
    assert.equal(otpRes.status, 200);
    assert.equal(otpRes.json.data.phone, '+917905502290');

    const verifyRes = await invokeApp(app, {
      method: 'POST',
      urlPath: '/api/v1/auth/customer/verify',
      body: { phone: '7905502290', token: '123456' },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.json.data.accessToken, 'cust_jwt_test');
    assert.equal(verifyRes.json.data.customer.phone, '+917905502290');
    assert.equal(authFactoryCalls, 2);
    assert.deepEqual(seenPhones, [
      'otp:+917905502290',
      'verify:+917905502290:123456:sms',
    ]);
    assert.equal(typeof getSupabaseAdmin, 'function');
  });

  test('10. Customer Email/Password register & login issue session, preserve customer profile, and Razorpay 401 returns structured 502 error', async () => {
    const repo = new InMemoryPlatformRepository();
    const createdEmails = new Map();

    const { app } = createApp({
      repository: repo,
      razorpayFactory: () => ({
        keyId: 'rzp_test_invalid',
        keySecret: 'invalid_secret',
        client: {
          orders: {
            create: async () => {
              const err = { statusCode: 401, error: { code: 'BAD_REQUEST_ERROR', description: 'Authentication failed' } };
              throw err;
            },
          },
        },
      }),
      adminAuthClientFactory: () => ({
        auth: {
          admin: {
            createUser: async ({ email, password, user_metadata }) => {
              if (createdEmails.has(email)) {
                return { data: null, error: { message: 'User already registered' } };
              }
              const user = {
                id: 'auth-email-cust-1',
                email,
                phone: '',
                user_metadata,
                password,
              };
              createdEmails.set(email, user);
              return { data: { user }, error: null };
            },
          },
        },
      }),
      authClientFactory: () => ({
        auth: {
          signInWithPassword: async ({ email, password }) => {
            const u = createdEmails.get(email);
            if (!u || u.password !== password) {
              return { data: null, error: { message: 'Invalid login credentials' } };
            }
            return {
              data: {
                session: { access_token: 'cust_email_jwt_1', expires_in: 3600 },
                user: u,
              },
              error: null,
            };
          },
        },
      }),
    });

    // Register
    const reg = await invokeApp(app, {
      method: 'POST',
      urlPath: '/api/v1/auth/customer/register',
      body: {
        fullName: 'Ansh Yadav',
        email: 'ansh@example.com',
        phone: '9876501234',
        password: 'password123',
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.json.data.accessToken, 'cust_email_jwt_1');
    assert.equal(reg.json.data.customer.phone, '+919876501234');
    assert.equal(reg.json.data.customer.email, 'ansh@example.com');

    // Duplicate phone blocked with 409
    const dupPhone = await invokeApp(app, {
      method: 'POST',
      urlPath: '/api/v1/auth/customer/register',
      body: {
        fullName: 'Other User',
        email: 'other@example.com',
        phone: '9876501234',
        password: 'password123',
      },
    });
    assert.equal(dupPhone.status, 409);

    // Bad password rejected with 401
    const badLogin = await invokeApp(app, {
      method: 'POST',
      urlPath: '/api/v1/auth/customer/login',
      body: { email: 'ansh@example.com', password: 'wrong' },
    });
    assert.equal(badLogin.status, 401);

    // Valid login succeeds with 200
    const goodLogin = await invokeApp(app, {
      method: 'POST',
      urlPath: '/api/v1/auth/customer/login',
      body: { email: 'ansh@example.com', password: 'password123' },
    });
    assert.equal(goodLogin.status, 200);
    assert.equal(goodLogin.json.data.customer.email, 'ansh@example.com');

    // Razorpay 401 returns structured 502 RAZORPAY_ORDER_FAILED instead of opaque 500
    const tbhBrand = await repo.getBrandBySlugOrId('tbh');
    const tbhMenu = await repo.getBrandMenuHydrated(tbhBrand.id);
    const firstItem = tbhMenu.products[0];
    const rzpFail = await invokeApp(app, {
      method: 'POST',
      urlPath: '/api/orders/create',
      body: { items: [{ productId: firstItem.id, itemName: firstItem.name, quantity: 1 }] },
    });
    assert.equal(rzpFail.status, 502);
    assert.equal(rzpFail.json.error.code, 'RAZORPAY_ORDER_FAILED');
    assert.match(rzpFail.json.error.message, /Authentication failed/);
  });

  test('11. SupabaseRepository.generateBrandOrderNumber falls back cleanly when nextval_order_seq RPC is missing', async () => {
    const { SupabaseRepository } = require('../repositories/supabaseRepository');
    let storedSeq = 0;

    const fakeDb = {
      rpc: async () => ({
        data: null,
        error: { code: 'PGRST202', message: 'Could not find the function public.nextval_order_seq' },
      }),
      from: (table) => {
        assert.equal(table, 'brands');
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({ data: { order_seq: storedSeq }, error: null }),
            }),
          }),
          update: (patch) => ({
            eq: (_col1, _val1) => ({
              eq: (_col2, expectedSeq) => ({
                select: () => ({
                  maybeSingle: async () => {
                    if (storedSeq !== expectedSeq) return { data: null, error: null };
                    storedSeq = patch.order_seq;
                    return { data: { order_seq: storedSeq }, error: null };
                  },
                }),
              }),
            }),
          }),
        };
      },
    };

    const repo = new SupabaseRepository(fakeDb);
    const num1 = await repo.generateBrandOrderNumber({ id: 'brand-bwl', slug: 'bawaal', order_prefix: 'BWL', order_seq: 0 });
    const num2 = await repo.generateBrandOrderNumber({ id: 'brand-bwl', slug: 'bawaal', order_prefix: 'BWL', order_seq: 0 });
    assert.equal(num1, 'BWL-0001');
    assert.equal(num2, 'BWL-0002');
  });

  test('12. SupabaseRepository order queries avoid PGRST201 order_status_history embed and attach histories & printer jobs cleanly', async () => {
    const { SupabaseRepository } = require('../repositories/supabaseRepository');
    const seenSelects = [];
    const baseOrder = {
      id: 'ord-1',
      order_number: 'BWL-0001',
      status: 'confirmed',
      payment_status: 'paid',
      order_items: [{ id: 'oi-1', product_name_snapshot: 'Chicken Roll' }],
    };

    const makeChain = (rows, single = false) => {
      const chain = {
        eq: () => chain,
        in: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => ({ data: rows[0] || null, error: null }),
        then: (resolve) => resolve({ data: single ? rows[0] || null : rows, error: null }),
      };
      return chain;
    };

    const fakeDb = {
      from: (table) => ({
        select: (cols) => {
          seenSelects.push({ table, cols });
          if (table === 'orders') {
            assert.equal(
              cols.includes('order_status_history'),
              false,
              'Must not embed order_status_history to avoid PGRST201 multi-FK error'
            );
            return makeChain([baseOrder]);
          }
          if (table === 'order_status_history') {
            return makeChain([
              { id: 'h1', order_id: 'ord-1', to_status: 'pending' },
              { id: 'h2', order_id: 'ord-1', to_status: 'confirmed' },
            ]);
          }
          if (table === 'printer_jobs') {
            return makeChain([{ id: 'pj-1', order_id: 'ord-1', status: 'queued' }]);
          }
          return makeChain([]);
        },
      }),
    };

    const repo = new SupabaseRepository(fakeDb);
    const byId = await repo.getOrderById('ord-1');
    assert.equal(byId.order_status_history.length, 2);

    const byNum = await repo.getOrderByNumber('BWL-0001');
    assert.equal(byNum.order_items.length, 1);
    assert.equal(byNum.order_status_history[1].to_status, 'confirmed');

    const listed = await repo.listOrders({ brandId: 'brand-bwl' });
    assert.equal(listed.length, 1);
    assert.equal(listed[0].order_status_history.length, 2);
    assert.equal(listed[0].printer_job.status, 'queued');
    assert.ok(seenSelects.length >= 6);
  });
});
