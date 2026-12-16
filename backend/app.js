const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const { getEnvConfig, getBrandRazorpayCredentials, normalizeOrigin } = require('./config/env');
const { isSupabaseServerConfigured } = require('./config/supabase');
const { SupabaseRepository } = require('./repositories/supabaseRepository');
const { createAuthMiddleware } = require('./middleware/auth');
const { createBrandContextMiddleware } = require('./middleware/brandContext');
const { publicLimiter, authLimiter, checkoutLimiter, adminLimiter } = require('./middleware/rateLimit');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const { OrderService } = require('./modules/orders/orderService');
const { PaymentService } = require('./modules/payments/paymentService');
const { TwilioMessagingService } = require('./services/twilioService');
const { createAuthRoutes } = require('./modules/auth/auth.routes');
const { createBrandsRoutes } = require('./modules/brands/brands.routes');
const { createOutletsRoutes } = require('./modules/outlets/outlets.routes');
const { createCatalogRoutes } = require('./modules/catalog/catalog.routes');
const { createInventoryRoutes } = require('./modules/inventory/inventory.routes');
const { createOffersRoutes } = require('./modules/offers/offers.routes');
const { createCustomersRoutes } = require('./modules/customers/customers.routes');
const { createOrdersRoutes } = require('./modules/orders/orders.routes');
const { createPaymentsRoutes } = require('./modules/payments/payments.routes');
const { createPrinterRoutes } = require('./modules/printer/printer.routes');
const { createNotificationsRoutes } = require('./modules/notifications/notifications.routes');
const { createAdminRoutes } = require('./modules/admin/admin.routes');
const { createLegacyOrderController } = require('./controllers/orderController');
const { createLegacyOrderRoutes } = require('./routes/orderRoutes');

/**
 * Creates configured Express application with injectable dependencies
 * for seamless Supabase PostgreSQL production operation and fast integration testing.
 */
function createApp({
  repository = new SupabaseRepository(),
  verifyJwt = undefined,
  authClientFactory = undefined,
  adminAuthClientFactory = undefined,
  razorpayFactory = undefined,
  emailSender = undefined,
  messagingService = new TwilioMessagingService(),
  getIo = () => null,
} = {}) {
  const cfg = getEnvConfig();
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  if (cfg.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  app.use((req, res, next) => {
    const rawOrigin = req.headers.origin;
    if (req.method === 'OPTIONS' && rawOrigin) {
      const normalized = normalizeOrigin(rawOrigin);
      if (!cfg.allowedOrigins.includes(normalized)) {
        return res.status(403).json({
          success: false,
          error: {
            code: 'CORS_ORIGIN_NOT_ALLOWED',
            message: `Origin "${rawOrigin}" is not allowed by FoodOps CORS policy.`,
          },
        });
      }
    }
    return next();
  });

  app.use(
    cors({
      origin: (origin, callback) => {
        // Native mobile apps, Razorpay webhooks, and server-to-server calls have no Origin header
        const normalized = normalizeOrigin(origin);
        if (!normalized || cfg.allowedOrigins.includes(normalized)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Brand-Slug',
        'X-Outlet-Id',
        'X-Printer-Api-Key',
        'Idempotency-Key',
      ],
      credentials: true,
    })
  );

  // Preserve exact raw wire bytes in req.rawBody for Razorpay webhook HMAC verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true }));

  const authMw = createAuthMiddleware({ repository, verifyJwt });
  const brandCtx = createBrandContextMiddleware(repository);
  const orderService = new OrderService({
    repository,
    razorpayFactory,
    emailSender,
    messagingService,
    getIo,
  });
  const paymentService = new PaymentService({
    repository,
    orderService,
    razorpayFactory,
  });

  // Health endpoints (/health, /api/health, /api/v1/health)
  const healthHandler = (_req, res) => {
    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'FoodOps Centralized Multi-Brand Express Backend',
      database: 'supabase-postgresql',
      supabaseConfigured: isSupabaseServerConfigured(),
    });
  };
  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);
  app.get('/api/v1/health', healthHandler);

  // Live database connectivity check (returns 200 when connected, 503 when unconfigured/unavailable)
  const databaseHealthHandler = async (_req, res) => {
    const dbHealth =
      typeof repository.checkDatabaseHealth === 'function'
        ? await repository.checkDatabaseHealth()
        : { configured: false, connected: false, mode: 'unknown', brandsCount: 0, brandSlugs: [], error: 'Not supported' };
    return res.status(dbHealth.connected ? 200 : 503).json({
      success: dbHealth.connected,
      timestamp: new Date().toISOString(),
      ...dbHealth,
    });
  };
  app.get('/api/health/database', publicLimiter, databaseHealthHandler);
  app.get('/api/v1/health/database', publicLimiter, databaseHealthHandler);

  // Live Management Demo Integration Status endpoint (non-secret operational telemetry only)
  const integrationStatusHandler = async (_req, res) => {
    const started = new Date().toISOString();
    const dbHealth =
      typeof repository.checkDatabaseHealth === 'function'
        ? await repository.checkDatabaseHealth()
        : { configured: false, connected: false, mode: 'unknown', brandsCount: 0, brandSlugs: [], error: null };

    const canonicalSlugs = ['tbh', 'bawaal', 'crave-it'];
    const brandStatuses = [];
    let globalOffersCount = 0;

    if (dbHealth.connected) {
      for (const slug of canonicalSlugs) {
        const brand = await repository.getBrandBySlugOrId(slug);
        if (!brand) {
          brandStatuses.push({
            slug,
            connected: false,
            outletsCount: 0,
            categoriesCount: 0,
            productsCount: 0,
            paymentConfigured: false,
            paymentMode: 'missing',
            error: `Brand '${slug}' row not found in database`,
          });
          continue;
        }
        const [outlets, menu] = await Promise.all([
          repository.listOutlets({ brandId: brand.id }),
          repository.getBrandMenuHydrated(brand.id, null),
        ]);
        const rzp = getBrandRazorpayCredentials(slug);
        const paymentMode = !rzp.keyId
          ? 'missing'
          : rzp.keyId.startsWith('rzp_live_')
          ? 'live'
          : 'test';
        brandStatuses.push({
          id: brand.id,
          slug: brand.slug,
          name: brand.name,
          connected: true,
          outletsCount: outlets.length,
          categoriesCount: (menu.categories || []).length,
          productsCount: (menu.products || []).length,
          paymentConfigured: Boolean(rzp.keyId),
          paymentMode,
          error: null,
        });
      }
      const offers = await repository.listOffers({ status: 'active' });
      globalOffersCount = offers.length;
    } else {
      for (const slug of canonicalSlugs) {
        const rzp = getBrandRazorpayCredentials(slug);
        brandStatuses.push({
          slug,
          connected: false,
          outletsCount: 0,
          categoriesCount: 0,
          productsCount: 0,
          paymentConfigured: Boolean(rzp.keyId),
          paymentMode: !rzp.keyId ? 'missing' : rzp.keyId.startsWith('rzp_live_') ? 'live' : 'test',
          error: dbHealth.error || 'Database unavailable',
        });
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        timestamp: started,
        backend: {
          status: 'ok',
          port: cfg.port,
          supabaseConfigured: isSupabaseServerConfigured(),
          allowedOriginsCount: cfg.allowedOrigins.length,
        },
        database: dbHealth,
        brands: brandStatuses,
        globalOffersCount,
        messaging: messagingService ? messagingService.getPublicStatus() : null,
      },
    });
  };
  app.get('/api/integration/status', publicLimiter, integrationStatusHandler);
  app.get('/api/v1/integration/status', publicLimiter, integrationStatusHandler);

  // Versioned Multi-Brand REST API (/api/v1/*)
  const brandsRouter = createBrandsRoutes({ repository, brandCtx });
  app.use(
    '/api/v1/auth',
    authLimiter,
    createAuthRoutes({ repository, authMw, authClientFactory, adminAuthClientFactory })
  );
  app.use('/api/v1/brands', publicLimiter, brandsRouter);
  app.use('/api/brands', publicLimiter, brandsRouter);
  app.use('/api/v1/outlets', publicLimiter, createOutletsRoutes({ repository, brandCtx }));
  app.use('/api/v1', publicLimiter, createCatalogRoutes({ repository }));
  app.use('/api/v1/inventory', adminLimiter, createInventoryRoutes({ repository, authMw, brandCtx }));
  app.use('/api/v1/offers', publicLimiter, createOffersRoutes({ repository, authMw }));
  app.use('/api/v1/customers', publicLimiter, createCustomersRoutes({ repository, authMw }));
  app.use('/api/v1', checkoutLimiter, createOrdersRoutes({ repository, orderService, authMw, brandCtx }));
  app.use('/api/v1/payments', checkoutLimiter, createPaymentsRoutes({ repository, paymentService, authMw }));
  app.use('/api/v1/printer', createPrinterRoutes({ repository }));
  app.use(
    '/api/v1/notifications',
    publicLimiter,
    createNotificationsRoutes({ repository, authMw, messagingService })
  );
  app.use(
    '/api/v1/admin',
    adminLimiter,
    createAdminRoutes({ repository, orderService, authMw, brandCtx })
  );

  // Legacy TBH Frontend & Electron Printer Compatibility Routes (mounted before /api/orders/:orderNumber)
  const legacyController = createLegacyOrderController({
    repository,
    orderService,
    razorpayFactory,
  });
  app.use('/api/orders', checkoutLimiter, createLegacyOrderRoutes(legacyController));

  // Unversioned multi-brand /api/orders & /api/cart/quote compatibility routes
  app.use('/api', checkoutLimiter, createOrdersRoutes({ repository, orderService, authMw, brandCtx }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, repository, orderService, paymentService };
}

module.exports = { createApp };
