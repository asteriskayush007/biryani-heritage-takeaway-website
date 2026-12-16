const Razorpay = require('razorpay');
const { getBrandRazorpayCredentials } = require('../config/env');
const { AppError } = require('../utils/apiResponse');

const instanceCache = new Map();

function createRazorpayClient(brandSlug) {
  const creds = getBrandRazorpayCredentials(brandSlug);
  if (!creds.keyId || !creds.keySecret) {
    throw new AppError(
      500,
      'PAYMENT_CONFIG_MISSING',
      `Razorpay server credentials are not configured for brand "${brandSlug}".`
    );
  }
  const cacheKey = `${creds.keyId}:${creds.keySecret.slice(0, 4)}`;
  if (!instanceCache.has(cacheKey)) {
    instanceCache.set(
      cacheKey,
      new Razorpay({
        key_id: creds.keyId,
        key_secret: creds.keySecret,
      })
    );
  }
  return {
    client: instanceCache.get(cacheKey),
    keyId: creds.keyId,
    keySecret: creds.keySecret,
    webhookSecret: creds.webhookSecret,
  };
}

async function createGatewayOrder(rzpClient, params) {
  try {
    return await rzpClient.orders.create(params);
  } catch (err) {
    const desc =
      err?.error?.description ||
      err?.message ||
      'Razorpay payment order creation failed.';
    const status = err?.statusCode === 401 ? 502 : 502;
    throw new AppError(
      status,
      'RAZORPAY_ORDER_FAILED',
      `Razorpay gateway error: ${desc}`
    );
  }
}

module.exports = {
  createRazorpayClient,
  createGatewayOrder,
};
