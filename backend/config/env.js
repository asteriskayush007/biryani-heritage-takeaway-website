const DEFAULT_ORIGINS = [
  'http://localhost:5173', // TBH Web / Admin Dev
  'http://localhost:5174', // Bawaal Food Web
  'http://localhost:5175', // Crave It Web
  'http://localhost:5176', // Local Vite alternate port
  'http://localhost:4173', // Admin PWA Preview
  'http://localhost:8081', // React Native Web / Expo
  'http://localhost:3000', // Electron Printer App
  'https://biryani-heritage-takeaway-website.vercel.app', // Production TBH Website
  'https://admin-dashboard-tbh.vercel.app', // Production Admin Dashboard PWA
];

function normalizeOrigin(value) {
  return String(value || '')
    .trim()
    .replace(/\/+$/, '');
}

function parseOriginList() {
  const extraCsv = String(process.env.ALLOWED_ORIGINS || process.env.CORS_ORIGINS || '')
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);

  const candidates = [
    normalizeOrigin(process.env.FRONTEND_URL),
    normalizeOrigin(process.env.ADMIN_PWA_URL),
    normalizeOrigin(process.env.BAWAAL_WEB_URL),
    normalizeOrigin(process.env.CRAVEIT_WEB_URL),
    ...extraCsv,
    ...DEFAULT_ORIGINS,
  ].filter(Boolean);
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
    mongoUri: process.env.MONGODB_URI || '',
    defaultTbhOutletCode: process.env.DEFAULT_TBH_OUTLET_CODE || 'TBH-LCKO-01',
    originBrandMap: (() => {
      const map = {};
      if (process.env.FRONTEND_URL) map[process.env.FRONTEND_URL.replace(/\/+$/, '')] = 'tbh';
      if (process.env.BAWAAL_WEB_URL) map[process.env.BAWAAL_WEB_URL.replace(/\/+$/, '')] = 'bawaal';
      if (process.env.CRAVEIT_WEB_URL) map[process.env.CRAVEIT_WEB_URL.replace(/\/+$/, '')] = 'crave-it';
      if (process.env.ORIGIN_BRAND_MAP) {
        try {
          Object.assign(map, JSON.parse(process.env.ORIGIN_BRAND_MAP));
        } catch {
          // ignore malformed optional JSON override
        }
      }
      return map;
    })(),
  };
}

module.exports = {
  getEnvConfig,
  getBrandRazorpayCredentials,
};
