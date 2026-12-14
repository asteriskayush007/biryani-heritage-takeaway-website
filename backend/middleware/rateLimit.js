const { rateLimit } = require('express-rate-limit');

function createLimiter(windowMs, max, message) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.DISABLE_RATE_LIMIT === 'true',
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message,
        },
      });
    },
  });
}

const publicLimiter = createLimiter(60 * 1000, 180, 'Too many requests, please try again shortly.');
const authLimiter = createLimiter(15 * 60 * 1000, 40, 'Too many authentication attempts. Try later.');
const checkoutLimiter = createLimiter(5 * 60 * 1000, 60, 'Too many checkout/payment requests.');
const adminLimiter = createLimiter(60 * 1000, 240, 'Admin rate limit exceeded.');

module.exports = {
  publicLimiter,
  authLimiter,
  checkoutLimiter,
  adminLimiter,
};
