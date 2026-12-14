process.env.NODE_ENV = 'test';
process.env.DISABLE_RATE_LIMIT = 'true';

const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { PassThrough, Readable } = require('stream');
const { after, test } = require('node:test');

const { createApp } = require('../app');
const { InMemoryPlatformRepository } = require('./inMemoryRepository');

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

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'foodops-env-admin-'));
const tempEnvPath = path.join(tmpDir, '.env');
const prevAdminEnvFile = process.env.ADMIN_ENV_FILE;

after(() => {
  if (prevAdminEnvFile === undefined) {
    delete process.env.ADMIN_ENV_FILE;
  } else {
    process.env.ADMIN_ENV_FILE = prevAdminEnvFile;
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('POST /api/v1/auth/admin/login authenticates .env admin and hot-reloads on .env password change', async () => {
  fs.writeFileSync(
    tempEnvPath,
    [
      'ADMIN_EMAIL=ops@test.invalid',
      'ADMIN_PASSWORD="InitialPass#123"',
      'ADMIN_NAME="Test Super Admin"',
      'ADMIN_SESSION_SECRET=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    ].join('\n'),
    'utf8'
  );
  process.env.ADMIN_ENV_FILE = tempEnvPath;

  const repository = new InMemoryPlatformRepository();
  const { app } = createApp({ repository });

  // 1. Wrong password returns 401
  const badRes = await invokeApp(app, {
    method: 'POST',
    urlPath: '/api/v1/auth/admin/login',
    body: { email: 'ops@test.invalid', password: 'WrongPassword!' },
  });
  assert.strictEqual(badRes.status, 401);
  assert.strictEqual(badRes.json.success, false);

  // 2. Correct .env password returns signed token & super_admin profile
  const loginRes = await invokeApp(app, {
    method: 'POST',
    urlPath: '/api/v1/auth/admin/login',
    body: { email: 'ops@test.invalid', password: 'InitialPass#123' },
  });
  assert.strictEqual(loginRes.status, 200);
  assert.strictEqual(loginRes.json.success, true);
  assert.strictEqual(loginRes.json.data.authMode, 'env_admin');
  assert.strictEqual(loginRes.json.data.user.role, 'super_admin');
  const firstToken = loginRes.json.data.accessToken;
  assert.ok(firstToken.startsWith('fop_adm.'));

  // 3. Token works on /api/v1/auth/me
  const meRes = await invokeApp(app, {
    method: 'GET',
    urlPath: '/api/v1/auth/me',
    headers: { authorization: `Bearer ${firstToken}` },
  });
  assert.strictEqual(meRes.status, 200);
  assert.strictEqual(meRes.json.data.email, 'ops@test.invalid');
  assert.ok(meRes.json.data.roles.includes('super_admin'));

  // 4. Updating ADMIN_PASSWORD in .env immediately enables new password & revokes old token
  fs.writeFileSync(
    tempEnvPath,
    [
      'ADMIN_EMAIL=ops@test.invalid',
      'ADMIN_PASSWORD="RotatedPass#456"',
      'ADMIN_NAME="Test Super Admin"',
      'ADMIN_SESSION_SECRET=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    ].join('\n'),
    'utf8'
  );

  const staleMeRes = await invokeApp(app, {
    method: 'GET',
    urlPath: '/api/v1/auth/me',
    headers: { authorization: `Bearer ${firstToken}` },
  });
  assert.strictEqual(staleMeRes.status, 401);

  const oldPassRes = await invokeApp(app, {
    method: 'POST',
    urlPath: '/api/v1/auth/admin/login',
    body: { email: 'ops@test.invalid', password: 'InitialPass#123' },
  });
  assert.strictEqual(oldPassRes.status, 401);

  const rotatedLoginRes = await invokeApp(app, {
    method: 'POST',
    urlPath: '/api/v1/auth/admin/login',
    body: { email: 'ops@test.invalid', password: 'RotatedPass#456' },
  });
  assert.strictEqual(rotatedLoginRes.status, 200);
  assert.ok(rotatedLoginRes.json.data.accessToken.startsWith('fop_adm.'));
});
