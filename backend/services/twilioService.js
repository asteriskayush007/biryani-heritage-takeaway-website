const { getTwilioConfig, normalizePhoneE164 } = require('../config/env');

const ORDER_NOTIFICATION_EVENTS = Object.freeze([
  'order_placed',
  'order_confirmed',
  'order_preparing',
  'order_ready',
  'order_dispatched',
  'order_delivered',
  'order_cancelled',
]);

const STATUS_TO_NOTIFICATION_EVENT = Object.freeze({
  pending: 'order_placed',
  confirmed: 'order_confirmed',
  preparing: 'order_preparing',
  ready: 'order_ready',
  out_for_delivery: 'order_dispatched',
  dispatched: 'order_dispatched',
  delivered: 'order_delivered',
  cancelled: 'order_cancelled',
});

const CANONICAL_BRAND_NAMES = Object.freeze({
  tbh: 'The Biryani Heritage (TBH)',
  bawaal: 'The Bawaal Food',
  'crave-it': 'Crave It',
});

function maskSid(value, visiblePrefix = 4, visibleSuffix = 4) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (raw.length <= visiblePrefix + visibleSuffix) {
    return `${raw.slice(0, 2)}***`;
  }
  return `${raw.slice(0, visiblePrefix)}...${raw.slice(-visibleSuffix)}`;
}

function maskPhone(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (raw.length <= 4) return '****';
  return `${raw.slice(0, 3)}******${raw.slice(-4)}`;
}

function resolveBrandSlug(brand, order = null) {
  const slug = String(brand?.slug || order?.brand_slug || order?.brandSlug || '')
    .trim()
    .toLowerCase();
  if (slug === 'tbh' || slug === 'bawaal' || slug === 'crave-it') {
    return slug;
  }
  return slug || 'tbh';
}

function resolveBrandIdentity(brand, order = null) {
  const slug = resolveBrandSlug(brand, order);
  const displayName = CANONICAL_BRAND_NAMES[slug] || brand?.name || 'FoodOps';
  return { slug, displayName };
}

function resolveOrderPhone(order) {
  const addr = order?.address_snapshot || {};
  const rawPhone =
    addr.recipientPhone ||
    addr.phone ||
    order?.customer_phone ||
    order?.customerPhone ||
    order?.phone ||
    '';
  return normalizePhoneE164(rawPhone);
}

function formatAmountRupees(order) {
  if (order?.total_paise !== undefined && order?.total_paise !== null) {
    return Math.round(Number(order.total_paise) / 100);
  }
  if (order?.total !== undefined && order?.total !== null) {
    return Number(order.total);
  }
  return 0;
}

function formatOrderSmsBody({ event, order, brand }) {
  const { displayName } = resolveBrandIdentity(brand, order);
  const orderNumber = String(order?.order_number || order?.orderId || order?.id || 'ORDER');
  const totalRupees = formatAmountRupees(order);
  const isTakeaway = String(order?.fulfillment_type || order?.fulfillmentType || '') === 'takeaway';
  const slotInfo = order?.takeaway_slot ? ` (${order.takeaway_slot})` : '';

  switch (event) {
    case 'order_placed':
      return `${displayName}: Order #${orderNumber} placed (Total Rs.${totalRupees}). We are processing your order.`;
    case 'order_confirmed':
      return `${displayName}: Order #${orderNumber} is confirmed! Thank you for ordering from ${displayName}.`;
    case 'order_preparing':
      return `${displayName}: Good news! Our kitchen has started preparing your order #${orderNumber}.`;
    case 'order_ready':
      return isTakeaway
        ? `${displayName}: Order #${orderNumber} is packed and ready for takeaway pickup${slotInfo}.`
        : `${displayName}: Order #${orderNumber} is packed and ready for pickup by our delivery partner.`;
    case 'order_dispatched':
      return `${displayName}: Order #${orderNumber} has been dispatched and is out for delivery.`;
    case 'order_delivered':
      return `${displayName}: Order #${orderNumber} has been delivered. Enjoy your meal!`;
    case 'order_cancelled':
      return `${displayName}: Order #${orderNumber} has been cancelled. Please contact support if you have questions.`;
    default:
      return `${displayName}: Update for order #${orderNumber}.`;
  }
}

function validateTwilioRuntimeConfig(cfg) {
  const missingCredentials = [];
  if (!cfg.accountSid) {
    missingCredentials.push('TWILIO_ACCOUNT_SID');
  }
  const hasApiKeyPair = Boolean(cfg.apiKey && cfg.apiSecret);
  const hasAuthToken = Boolean(cfg.authToken);
  if (!hasApiKeyPair && !hasAuthToken) {
    if (!cfg.apiKey && !cfg.apiSecret) {
      missingCredentials.push('TWILIO_API_KEY', 'TWILIO_API_SECRET');
    } else if (!cfg.apiKey) {
      missingCredentials.push('TWILIO_API_KEY');
    } else {
      missingCredentials.push('TWILIO_API_SECRET');
    }
  }

  if (missingCredentials.length > 0) {
    return {
      ok: false,
      code: 'TWILIO_CREDENTIALS_MISSING',
      error: `Twilio credentials missing: configure ${missingCredentials.join(', ')}.`,
      authMode: 'missing',
      senderMode: cfg.messagingServiceSid
        ? 'messaging_service'
        : cfg.fromNumber
        ? 'from_number'
        : 'missing',
    };
  }

  const authMode = hasApiKeyPair ? 'api_key' : 'auth_token';

  if (cfg.messagingServiceSid) {
    if (!/^MG[0-9a-f]{32}$/i.test(cfg.messagingServiceSid)) {
      return {
        ok: false,
        code: 'TWILIO_INVALID_MESSAGING_SERVICE_SID',
        error: 'TWILIO_MESSAGING_SERVICE_SID format is invalid (expected MGxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx).',
        authMode,
        senderMode: 'messaging_service',
      };
    }
    return { ok: true, code: null, error: null, authMode, senderMode: 'messaging_service' };
  }

  if (cfg.fromNumber) {
    return { ok: true, code: null, error: null, authMode, senderMode: 'from_number' };
  }

  return {
    ok: false,
    code: 'TWILIO_SENDER_MISSING',
    error: cfg.trialMode
      ? 'Twilio trial sender number missing: confirm the Twilio-assigned trial sender number on Try Out SMS and set TWILIO_FROM_NUMBER.'
      : 'Twilio sender configuration missing: set TWILIO_MESSAGING_SERVICE_SID or a valid TWILIO_FROM_NUMBER.',
    authMode,
    senderMode: 'missing',
  };
}

class TwilioMessagingService {
  constructor({ envReader = getTwilioConfig, fetchImpl = globalThis.fetch, logger = console } = {}) {
    this.envReader = envReader;
    this.fetchImpl = fetchImpl;
    this.logger = logger;
    this.lastTestResult = null;
    this.lastError = null;
    this.lastSentSummary = null;
  }

  getPublicStatus(brandSlug = null) {
    const cfg = this.envReader(brandSlug);
    const validation = validateTwilioRuntimeConfig(cfg);
    return {
      provider: 'twilio',
      configured: validation.ok,
      connectionStatus: validation.ok ? 'configured' : 'error',
      credentialsConfigured: validation.code !== 'TWILIO_CREDENTIALS_MISSING',
      authMode: validation.authMode,
      accountSidMasked: maskSid(cfg.accountSid),
      apiKeyMasked: maskSid(cfg.apiKey),
      senderConfigured: validation.senderMode !== 'missing',
      senderMode: validation.senderMode,
      messagingServiceSidConfigured: Boolean(cfg.messagingServiceSid),
      messagingServiceSidMasked: maskSid(cfg.messagingServiceSid),
      fromNumberConfigured: Boolean(cfg.fromNumber),
      fromNumberMasked: maskPhone(cfg.fromNumber),
      trialMode: Boolean(cfg.trialMode),
      verifiedRecipientsCount: Array.isArray(cfg.verifiedRecipients) ? cfg.verifiedRecipients.length : 0,
      supportedEvents: [...ORDER_NOTIFICATION_EVENTS],
      lastTestResult: this.lastTestResult,
      lastSentSummary: this.lastSentSummary,
      error: validation.error || this.lastError,
    };
  }

  async sendSms({ to, body, brandSlug = null }) {
    const cfg = this.envReader(brandSlug);
    const validation = validateTwilioRuntimeConfig(cfg);
    if (!validation.ok) {
      this.lastError = validation.error;
      return {
        sent: false,
        skipped: true,
        reason: validation.code,
        error: validation.error,
        senderMode: validation.senderMode,
      };
    }

    const normalizedTo = normalizePhoneE164(to);
    if (!normalizedTo) {
      return {
        sent: false,
        skipped: true,
        reason: 'INVALID_RECIPIENT_PHONE',
        error: 'Customer phone number is missing or invalid for SMS delivery.',
        senderMode: validation.senderMode,
      };
    }

    if (
      cfg.trialMode &&
      Array.isArray(cfg.verifiedRecipients) &&
      cfg.verifiedRecipients.length > 0 &&
      !cfg.verifiedRecipients.includes(normalizedTo)
    ) {
      return {
        sent: false,
        skipped: true,
        reason: 'TWILIO_TRIAL_UNVERIFIED_RECIPIENT',
        error:
          'Twilio Trial Mode restriction: recipient is not in TWILIO_VERIFIED_RECIPIENTS.',
        senderMode: validation.senderMode,
      };
    }

    if (typeof this.fetchImpl !== 'function') {
      const error = 'No HTTP fetch implementation available for Twilio REST API.';
      this.lastError = error;
      return {
        sent: false,
        skipped: false,
        reason: 'FETCH_UNAVAILABLE',
        error,
        senderMode: validation.senderMode,
      };
    }

    const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.accountSid)}/Messages.json`;
    const authUser = validation.authMode === 'api_key' ? cfg.apiKey : cfg.accountSid;
    const authSecret = validation.authMode === 'api_key' ? cfg.apiSecret : cfg.authToken;
    const basicToken = Buffer.from(`${authUser}:${authSecret}`).toString('base64');

    const params = new URLSearchParams();
    params.set('To', normalizedTo);
    params.set('Body', String(body || ''));
    if (validation.senderMode === 'messaging_service') {
      params.set('MessagingServiceSid', cfg.messagingServiceSid);
    } else {
      params.set('From', cfg.fromNumber);
    }

    try {
      const response = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicToken}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const errorMessage =
          payload?.message || `Twilio API returned HTTP ${response.status}`;
        this.lastError = errorMessage;
        return {
          sent: false,
          skipped: false,
          reason: payload?.code ? `TWILIO_${payload.code}` : 'TWILIO_API_ERROR',
          httpStatus: response.status,
          twilioCode: payload?.code || null,
          error: errorMessage,
          senderMode: validation.senderMode,
        };
      }

      this.lastError = null;
      this.lastSentSummary = {
        sid: payload.sid || null,
        status: payload.status || 'queued',
        brandSlug: brandSlug || null,
        senderMode: validation.senderMode,
        toMasked: maskPhone(normalizedTo),
        sentAt: new Date().toISOString(),
      };

      return {
        sent: true,
        skipped: false,
        sid: payload.sid || null,
        status: payload.status || 'queued',
        senderMode: validation.senderMode,
        toMasked: maskPhone(normalizedTo),
      };
    } catch (err) {
      const message = err?.message || 'Network error calling Twilio API';
      this.lastError = message;
      return {
        sent: false,
        skipped: false,
        reason: 'TWILIO_NETWORK_ERROR',
        error: message,
        senderMode: validation.senderMode,
      };
    }
  }

  async notifyOrderEvent({ event, order, brand = null }) {
    try {
      if (!ORDER_NOTIFICATION_EVENTS.includes(event)) {
        return {
          sent: false,
          skipped: true,
          reason: 'UNSUPPORTED_NOTIFICATION_EVENT',
          error: `Unsupported notification event: ${event}`,
        };
      }

      const brandIdentity = resolveBrandIdentity(brand, order);
      const recipientPhone = resolveOrderPhone(order);
      if (!recipientPhone) {
        return {
          sent: false,
          skipped: true,
          reason: 'MISSING_CUSTOMER_PHONE',
          brandSlug: brandIdentity.slug,
          event,
        };
      }

      const body = formatOrderSmsBody({ event, order, brand });
      const result = await this.sendSms({
        to: recipientPhone,
        body,
        brandSlug: brandIdentity.slug,
      });

      return {
        ...result,
        event,
        brandSlug: brandIdentity.slug,
        brandName: brandIdentity.displayName,
        orderNumber: order?.order_number || order?.orderId || null,
        body,
      };
    } catch (err) {
      if (this.logger && typeof this.logger.warn === 'function') {
        this.logger.warn(`Twilio notifyOrderEvent (${event}) failed:`, err?.message || err);
      }
      return {
        sent: false,
        skipped: false,
        reason: 'NOTIFICATION_HANDLER_ERROR',
        error: err?.message || 'Unexpected Twilio handler error',
        event,
      };
    }
  }

  notifyOrderPlaced({ order, brand = null }) {
    return this.notifyOrderEvent({ event: 'order_placed', order, brand });
  }

  notifyOrderConfirmed({ order, brand = null }) {
    return this.notifyOrderEvent({ event: 'order_confirmed', order, brand });
  }

  notifyOrderPreparing({ order, brand = null }) {
    return this.notifyOrderEvent({ event: 'order_preparing', order, brand });
  }

  notifyOrderReady({ order, brand = null }) {
    return this.notifyOrderEvent({ event: 'order_ready', order, brand });
  }

  notifyOrderDispatched({ order, brand = null }) {
    return this.notifyOrderEvent({ event: 'order_dispatched', order, brand });
  }

  notifyOrderDelivered({ order, brand = null }) {
    return this.notifyOrderEvent({ event: 'order_delivered', order, brand });
  }

  notifyOrderCancelled({ order, brand = null }) {
    return this.notifyOrderEvent({ event: 'order_cancelled', order, brand });
  }

  /**
   * Safe diagnostic check for the Admin Integration page.
   * Validates credentials, sender mode, brand isolation, and message formatting
   * in dry-run mode without sending live SMS to customers.
   */
  runDiagnosticCheck({ brandSlug = 'tbh', event = 'order_placed', actorEmail = null } = {}) {
    const brandIdentity = resolveBrandIdentity({ slug: brandSlug });
    const cfg = this.envReader(brandIdentity.slug);
    const validation = validateTwilioRuntimeConfig(cfg);
    const safeEvent = ORDER_NOTIFICATION_EVENTS.includes(event) ? event : 'order_placed';

    const sampleOrder = {
      order_number: `${brandIdentity.slug === 'tbh' ? 'TBH' : brandIdentity.slug === 'bawaal' ? 'BWL' : 'CRV'}-DIAG-001`,
      total_paise: 49900,
      fulfillment_type: 'delivery',
      brand_slug: brandIdentity.slug,
    };
    const previewBody = formatOrderSmsBody({
      event: safeEvent,
      order: sampleOrder,
      brand: { slug: brandIdentity.slug, name: brandIdentity.displayName },
    });

    const result = {
      testedAt: new Date().toISOString(),
      mode: 'dry_run',
      success: validation.ok,
      brandSlug: brandIdentity.slug,
      brandName: brandIdentity.displayName,
      event: safeEvent,
      senderMode: validation.senderMode,
      previewMessage: previewBody,
      error: validation.error || null,
      testedBy: actorEmail || null,
    };

    this.lastTestResult = result;
    this.lastError = validation.error || null;
    return result;
  }
}

module.exports = {
  ORDER_NOTIFICATION_EVENTS,
  STATUS_TO_NOTIFICATION_EVENT,
  CANONICAL_BRAND_NAMES,
  maskSid,
  maskPhone,
  resolveBrandSlug,
  resolveBrandIdentity,
  resolveOrderPhone,
  formatOrderSmsBody,
  validateTwilioRuntimeConfig,
  TwilioMessagingService,
};
