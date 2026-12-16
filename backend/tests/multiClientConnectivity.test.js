const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { Readable, PassThrough } = require('stream');

const ORIGINAL_ENV = { ...process.env };

function restoreEnv() {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, ORIGINAL_ENV);
}

function invokeApp(app, { method = 'GET', path, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const payloadStr = body !== null ? JSON.stringify(body) : null;
    const reqHeaders = {
      host: 'biryani-heritage-takeaway-website.onrender.com',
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
      writeHead(code, hdrs = {}) {
        this.statusCode = code;
        for (const [k, v] of Object.entries(hdrs)) {
          resHeaders[k.toLowerCase()] = v;
        }
        return this;
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      set(name, value) {
        if (typeof name === 'object') {
          for (const [k, v] of Object.entries(name)) {
            resHeaders[k.toLowerCase()] = v;
          }
        } else {
          resHeaders[name.toLowerCase()] = value;
        }
        return this;
      },
      header(name, value) {
        return this.set(name, value);
      },
      write(chunk) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        return true;
      },
      end(chunk) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = text;
        }
        resolve({ status: this.statusCode, headers: resHeaders, body: json });
      },
      json(obj) {
        resHeaders['content-type'] = 'application/json';
        return this.end(JSON.stringify(obj));
      },
      send(val) {
        return this.end(typeof val === 'object' ? JSON.stringify(val) : String(val ?? ''));
      },
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
      else res.status(404).end();
    });
  });
}

describe('Multi-Client FoodOps Connectivity, CORS & Brand Isolation', () => {
  afterEach(() => {
    restoreEnv();
  });

  const { createApp } = require('../app');
  const { getEnvConfig } = require('../config/env');
  const { InMemoryPlatformRepository } = require('./inMemoryRepository');

  it('separates dev localhost origins from NODE_ENV=production and strips trailing slashes + wildcards', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.ALLOW_LOCALHOST_CORS;
    process.env.ADMIN_PWA_URL = 'https://admin-dashboard-tbh.vercel.app/';
    process.env.FRONTEND_URL = 'https://biryani-heritage-takeaway-website.vercel.app/';
    process.env.BAWAAL_WEB_URL = 'https://bawaal-food.vercel.app/';
    process.env.CRAVEIT_WEB_URL = 'https://crave-it-ivory.vercel.app/';
    process.env.ALLOWED_ORIGINS = '*, https://extra-preview.vercel.app/ , http://localhost:5173';

    const prodCfg = getEnvConfig();
    assert.ok(prodCfg.allowedOrigins.includes('https://admin-dashboard-tbh.vercel.app'));
    assert.ok(prodCfg.allowedOrigins.includes('https://biryani-heritage-takeaway-website.vercel.app'));
    assert.ok(prodCfg.allowedOrigins.includes('https://bawaal-food.vercel.app'));
    assert.ok(prodCfg.allowedOrigins.includes('https://crave-it-ivory.vercel.app'));
    assert.ok(prodCfg.allowedOrigins.includes('https://extra-preview.vercel.app'));
    assert.ok(!prodCfg.allowedOrigins.includes('*'), 'Wildcard * must never be allowed with credentials');
    assert.ok(
      !prodCfg.allowedOrigins.includes('http://localhost:8081'),
      'Dev localhost origins must not be included by default in production'
    );

    assert.equal(prodCfg.originBrandMap['https://biryani-heritage-takeaway-website.vercel.app'], 'tbh');
    assert.equal(prodCfg.originBrandMap['https://bawaal-food.vercel.app'], 'bawaal');
    assert.equal(prodCfg.originBrandMap['https://crave-it-ivory.vercel.app'], 'crave-it');
    assert.equal(prodCfg.originBrandMap['https://admin-dashboard-tbh.vercel.app'], undefined);

    process.env.NODE_ENV = 'development';
    const devCfg = getEnvConfig();
    assert.ok(devCfg.allowedOrigins.includes('http://localhost:5173'));
    assert.ok(devCfg.allowedOrigins.includes('http://localhost:8081'));
  });

  it('allows exact preflight & requests for all 4 Vercel origins without wildcard, and rejects unknown origins', async () => {
    process.env.NODE_ENV = 'production';
    process.env.DISABLE_RATE_LIMIT = 'true';
    process.env.ADMIN_PWA_URL = 'https://admin-dashboard-tbh.vercel.app';
    process.env.FRONTEND_URL = 'https://biryani-heritage-takeaway-website.vercel.app';
    process.env.BAWAAL_WEB_URL = 'https://bawaal-food.vercel.app';
    process.env.CRAVEIT_WEB_URL = 'https://crave-it-ivory.vercel.app';

    const repo = new InMemoryPlatformRepository();
    const { app } = createApp({ repository: repo });

    const approvedOrigins = [
      'https://admin-dashboard-tbh.vercel.app',
      'https://biryani-heritage-takeaway-website.vercel.app',
      'https://bawaal-food.vercel.app',
      'https://crave-it-ivory.vercel.app',
    ];

    for (const origin of approvedOrigins) {
      const preflight = await invokeApp(app, {
        method: 'OPTIONS',
        path: '/api/v1/brands/tbh/config',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type,authorization',
        },
      });
      assert.equal(preflight.status, 204, `Expected 204 preflight for ${origin}`);
      assert.equal(preflight.headers['access-control-allow-origin'], origin);
      assert.notEqual(preflight.headers['access-control-allow-origin'], '*');
      assert.equal(preflight.headers['access-control-allow-credentials'], 'true');
    }

    const evilPreflight = await invokeApp(app, {
      method: 'OPTIONS',
      path: '/api/v1/brands/tbh/config',
      headers: {
        origin: 'https://malicious-clone.example',
        'access-control-request-method': 'POST',
      },
    });
    assert.equal(evilPreflight.status, 403);
    assert.equal(evilPreflight.headers['access-control-allow-origin'], undefined);
    assert.equal(evilPreflight.body?.error?.code, 'CORS_ORIGIN_NOT_ALLOWED');

    const evilGet = await invokeApp(app, {
      method: 'GET',
      path: '/api/v1/brands/tbh/config',
      headers: { origin: 'https://malicious-clone.example' },
    });
    assert.equal(evilGet.headers['access-control-allow-origin'], undefined);
  });

  it('supports React Native requests without Origin header and enforces strict brand isolation for web origins', async () => {
    process.env.NODE_ENV = 'production';
    process.env.DISABLE_RATE_LIMIT = 'true';
    process.env.ADMIN_PWA_URL = 'https://admin-dashboard-tbh.vercel.app';
    process.env.FRONTEND_URL = 'https://biryani-heritage-takeaway-website.vercel.app';
    process.env.BAWAAL_WEB_URL = 'https://bawaal-food.vercel.app';
    process.env.CRAVEIT_WEB_URL = 'https://crave-it-ivory.vercel.app';

    const repo = new InMemoryPlatformRepository();
    const { app } = createApp({
      repository: repo,
      verifyJwt: async (token) => {
        if (token === 'super-jwt') return { id: 'admin-super', email: 'super@foodops.test' };
        throw new Error('Bad JWT');
      },
    });

    // React Native request without Origin header succeeds for all 3 brands
    for (const slug of ['tbh', 'bawaal', 'crave-it']) {
      const rnRes = await invokeApp(app, {
        method: 'GET',
        path: `/api/v1/brands/${slug}/config`,
      });
      assert.equal(rnRes.status, 200);
      assert.equal(rnRes.body.data.brand.slug, slug);
    }

    // Own-brand requests succeed
    const tbhOwn = await invokeApp(app, {
      path: '/api/v1/brands/tbh/config',
      headers: { origin: 'https://biryani-heritage-takeaway-website.vercel.app' },
    });
    assert.equal(tbhOwn.status, 200);

    const bawaalOwn = await invokeApp(app, {
      path: '/api/v1/brands/bawaal/config',
      headers: { origin: 'https://bawaal-food.vercel.app' },
    });
    assert.equal(bawaalOwn.status, 200);

    const craveOwn = await invokeApp(app, {
      path: '/api/v1/brands/crave-it/config',
      headers: { origin: 'https://crave-it-ivory.vercel.app' },
    });
    assert.equal(craveOwn.status, 200);

    // Cross-brand web origin tampering is blocked (403 FORBIDDEN_CROSS_BRAND_ORIGIN)
    const cross1 = await invokeApp(app, {
      path: '/api/v1/brands/bawaal/config',
      headers: { origin: 'https://biryani-heritage-takeaway-website.vercel.app' },
    });
    assert.equal(cross1.status, 403);
    assert.equal(cross1.body?.error?.code, 'FORBIDDEN_CROSS_BRAND_ORIGIN');

    const cross2 = await invokeApp(app, {
      path: '/api/v1/brands/tbh/menu',
      headers: { origin: 'https://bawaal-food.vercel.app' },
    });
    assert.equal(cross2.status, 403);

    const cross3 = await invokeApp(app, {
      path: '/api/v1/brands/tbh/config',
      headers: { origin: 'https://crave-it-ivory.vercel.app' },
    });
    assert.equal(cross3.status, 403);

    // Legacy TBH /api/orders/create also blocks non-TBH web origins
    const legacyCross = await invokeApp(app, {
      method: 'POST',
      path: '/api/orders/create',
      headers: { origin: 'https://bawaal-food.vercel.app' },
      body: { items: [{ itemName: 'Awadhi Mutton Biryani', quantity: 1 }] },
    });
    assert.equal(legacyCross.status, 403);
    assert.equal(legacyCross.body?.error?.code, 'FORBIDDEN_CROSS_BRAND_ORIGIN');

    // Admin origin is unpinned and can manage all 3 brands
    for (const slug of ['tbh', 'bawaal', 'crave-it']) {
      const adminBrands = await invokeApp(app, {
        path: `/api/v1/brands/${slug}/config`,
        headers: {
          origin: 'https://admin-dashboard-tbh.vercel.app',
          authorization: 'Bearer super-jwt',
        },
      });
      assert.equal(adminBrands.status, 200);
    }
  });
});
