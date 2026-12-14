const crypto = require('crypto');

/**
 * Constant-time string/hex comparison resistant to timing side-channels.
 */
function timingSafeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function computeRazorpayPaymentHmac(razorpayOrderId, razorpayPaymentId, keySecret) {
  return crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
}

function verifyRazorpayPaymentSignature({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  keySecret,
}) {
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || !keySecret) {
    return false;
  }
  const expected = computeRazorpayPaymentHmac(razorpayOrderId, razorpayPaymentId, keySecret);
  return timingSafeEqualString(expected, String(razorpaySignature).trim());
}

/**
 * Verifies Razorpay webhook HMAC-SHA256 using the exact raw request body Buffer.
 */
function verifyRazorpayWebhookSignature({ rawBody, signatureHeader, webhookSecret }) {
  if (!rawBody || !signatureHeader || !webhookSecret) return false;
  const bodyBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(bodyBuffer)
    .digest('hex');
  return timingSafeEqualString(expected, String(signatureHeader).trim());
}

/**
 * Escapes untrusted customer text prior to HTML email template interpolation.
 */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Deterministic UUIDv5-style helper using SHA-256 namespace bytes for idempotent migrations.
 */
function deterministicUuid(namespace, key) {
  const hash = crypto.createHash('sha256').update(`${namespace}:${key}`).digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

module.exports = {
  timingSafeEqualString,
  computeRazorpayPaymentHmac,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  escapeHtml,
  deterministicUuid,
};
