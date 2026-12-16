const DEV_LOCALHOST_ORIGINS = [
  'http://localhost:5173', // TBH Web / Admin Dev
  'http://localhost:5174', // Bawaal Food Web
  'http://localhost:5175', // Crave It Web
  'http://localhost:5176', // Local Vite alternate port
  'http://localhost:4173', // Admin PWA Preview
  'http://localhost:8081', // React Native Web / Expo
  'http://localhost:3000', // Electron Printer App
];

const PRODUCTION_DEFAULT_ORIGINS = [
  'https://admin-dashboard-tbh.vercel.app', // Production Admin Dashboard PWA
  'https://biryani-heritage-takeaway-website.vercel.app', // Production TBH Website
  'https://bawaal-food.vercel.app', // Production Bawaal Food Website
  'https://crave-it-ivory.vercel.app', // Production Crave It Website
];

const PRODUCTION_ORIGIN_BRAND_DEFAULTS = {
  'https://biryani-heritage-takeaway-website.vercel.app': 'tbh',
  'https://bawaal-food.vercel.app': 'bawaal',
  'https://crave-it-ivory.vercel.app': 'crave-it',
};

function normalizeOrigin(value) {
  return String(value || '')
    .trim()
    .replace(/\/+$/, '');
}

function parseOriginList() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const includeLocalhost =
    nodeEnv !== 'production' || process.env.ALLOW_LOCALHOST_CORS === 'true';

  const extraCsv = String(process.env.ALLOWED_ORIGINS || process.env.CORS_ORIGINS || '')
    .split(',')
    .map(normalizeOrigin)
    .filter((o) => Boolean(o) && o !== '*');

  const candidates = [
    ...PRODUCTION_DEFAULT_ORIGINS,
    normalizeOrigin(process.env.FRONTEND_URL),
    normalizeOrigin(process.env.ADMIN_PWA_URL),
    normalizeOrigin(process.env.BAWAAL_WEB_URL),
    normalizeOrigin(process.env.CRAVEIT_WEB_URL),
    ...extraCsv,
    ...(includeLocalhost ? DEV_LOCALHOST_ORIGINS : []),
  ].filter((o) => Boolean(o) && o !== '*');

  return [...new Set(candidates)];
}

/**
 * Resolves per-brand Razorpay credentials exclusively on the server.
 * Supports BRAND-specific overrides (e.g. RAZORPAY_KEY_ID_TBH / RAZORPAY_KEY_SECRET_BAWAAL)
 * with safe fallback to base RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET.
 */
function getBrandRazorpayCredentials(brandSlug) {
  const suffix = String(brandSlug || 'tbh')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_');

  return {
    keyId: process.env[`RAZORPAY_KEY_ID_${suffix}`] || process.env.RAZORPAY_KEY_ID || '',
    keySecret:
      process.env[`RAZORPAY_KEY_SECRET_${suffix}`] || process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret:
      process.env[`RAZORPAY_WEBHOOK_SECRET_${suffix}`] ||
      process.env.RAZORPAY_WEBHOOK_SECRET ||
      '',
  };
}

function normalizePhoneE164(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const cleaned = raw.replace(/[\s()-]+/g, '');
  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1).replace(/\D/g, '');
    return digits.length >= 8 ? `+${digits}` : '';
  }
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return digits.length >= 8 ? `+${digits}` : '';
}

function getTwilioConfig(brandSlug = null) {
  const suffix = brandSlug
    ? String(brandSlug)
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '_')
    : '';

  const accountSid = String(process.env.TWILIO_ACCOUNT_SID || '').trim();
  const apiKey = String(process.env.TWILIO_API_KEY || '').trim();
  const apiSecret = String(process.env.TWILIO_API_SECRET || '').trim();
  const authToken = String(process.env.TWILIO_AUTH_TOKEN || '').trim();

  const messagingServiceSid = String(
    (suffix && process.env[`TWILIO_MESSAGING_SERVICE_SID_${suffix}`]) ||
      process.env.TWILIO_MESSAGING_SERVICE_SID ||
      ''
  ).trim();

  const rawFromNumber = String(
    (suffix && process.env[`TWILIO_FROM_NUMBER_${suffix}`]) ||
      process.env.TWILIO_FROM_NUMBER ||
      ''
  ).trim();

  const fromNumber = normalizePhoneE164(rawFromNumber);
  const trialMode = String(process.env.TWILIO_TRIAL_MODE || '').trim().toLowerCase() === 'true';
  const verifiedRecipients = [
    ...new Set(
      String(process.env.TWILIO_VERIFIED_RECIPIENTS || '')
        .split(',')
        .map(normalizePhoneE164)
        .filter(Boolean)
    ),
  ];

  return {
    accountSid,
    apiKey,
    apiSecret,
    authToken,
    messagingServiceSid,
    fromNumber,
    rawFromNumber,
    trialMode,
    verifiedRecipients,
  };
}

function getEnvConfig() {
  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: Number(process.env.PORT || 5001),
    allowedOrigins: parseOriginList(),
    supabaseUrl: (process.env.SUPABASE_URL || '').replace(/\/+$/, ''),
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
    printerApiKey: process.env.PRINTER_API_KEY || '',
    smtpEmail: process.env.SMTP_EMAIL || '',
    smtpPassword: process.env.SMTP_PASSWORD || '',
    sellerEmail: process.env.SELLER_EMAIL || '',
    twilio: (() => {
      const cfg = getTwilioConfig();
      return {
        accountSidConfigured: Boolean(cfg.accountSid),
        apiKeyConfigured: Boolean(cfg.apiKey),
        apiSecretConfigured: Boolean(cfg.apiSecret),
        authTokenConfigured: Boolean(cfg.authToken),
        messagingServiceSidConfigured: Boolean(cfg.messagingServiceSid),
        fromNumberConfigured: Boolean(cfg.fromNumber),
        trialMode: cfg.trialMode,
        verifiedRecipientsCount: cfg.verifiedRecipients.length,
      };
    })(),
    mongoUri: process.env.MONGODB_URI || '',
    defaultTbhOutletCode: process.env.DEFAULT_TBH_OUTLET_CODE || 'TBH-LCKO-01',
    originBrandMap: (() => {
      const map = { ...PRODUCTION_ORIGIN_BRAND_DEFAULTS };
      const tbhOrigin = normalizeOrigin(process.env.FRONTEND_URL);
      const bawaalOrigin = normalizeOrigin(process.env.BAWAAL_WEB_URL);
      const craveOrigin = normalizeOrigin(process.env.CRAVEIT_WEB_URL);
      if (tbhOrigin) map[tbhOrigin] = 'tbh';
      if (bawaalOrigin) map[bawaalOrigin] = 'bawaal';
      if (craveOrigin) map[craveOrigin] = 'crave-it';
      if (process.env.ORIGIN_BRAND_MAP) {
        try {
          const parsed = JSON.parse(process.env.ORIGIN_BRAND_MAP);
          for (const [k, v] of Object.entries(parsed)) {
            const norm = normalizeOrigin(k);
            if (norm) map[norm] = v;
          }
        } catch {
          // ignore malformed optional JSON override
        }
      }
      return map;
    })(),
    devLocalhostOrigins: [...DEV_LOCALHOST_ORIGINS],
    productionDefaultOrigins: [...PRODUCTION_DEFAULT_ORIGINS],
  };
}

module.exports = {
  getEnvConfig,
  getBrandRazorpayCredentials,
  getTwilioConfig,
  normalizePhoneE164,
  normalizeOrigin,
  DEV_LOCALHOST_ORIGINS,
  PRODUCTION_DEFAULT_ORIGINS,
};
