const express = require('express');
const { z } = require('zod');
const { asyncHandler, sendOk } = require('../../utils/apiResponse');
const {
  ORDER_NOTIFICATION_EVENTS,
  TwilioMessagingService,
} = require('../../services/twilioService');

const twilioTestSchema = z.object({
  brandSlug: z.enum(['tbh', 'bawaal', 'crave-it']).optional().default('tbh'),
  event: z.enum(ORDER_NOTIFICATION_EVENTS).optional().default('order_placed'),
});

function createNotificationsRoutes({
  repository,
  authMw,
  messagingService = new TwilioMessagingService(),
}) {
  const router = express.Router();

  router.get(
    '/twilio/status',
    authMw.requireAuth,
    authMw.requirePermission('settings:manage', { scope: 'none' }),
    asyncHandler(async (_req, res) => {
      return sendOk(res, messagingService.getPublicStatus());
    })
  );

  router.post(
    '/twilio/test',
    authMw.requireAuth,
    authMw.requirePermission('settings:manage', { scope: 'none' }),
    asyncHandler(async (req, res) => {
      const parsed = twilioTestSchema.parse(req.body || {});
      const result = messagingService.runDiagnosticCheck({
        brandSlug: parsed.brandSlug,
        event: parsed.event,
        actorEmail: req.auth?.user?.email || null,
      });
      return sendOk(res, {
        testResult: result,
        status: messagingService.getPublicStatus(parsed.brandSlug),
      });
    })
  );

  router.get(
    '/',
    authMw.requireAuth,
    asyncHandler(async (req, res) => {
      const { data, error } = await repository.db
        .from('notifications')
        .select('*')
        .eq('recipient_user_id', req.auth.user.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw new Error(error.message);
      return sendOk(res, data || []);
    })
  );

  router.patch(
    '/:id/read',
    authMw.requireAuth,
    asyncHandler(async (req, res) => {
      const { data, error } = await repository.db
        .from('notifications')
        .update({ is_read: true })
        .eq('id', req.params.id)
        .eq('recipient_user_id', req.auth.user.id)
        .select('*')
        .maybeSingle();
      if (error) throw new Error(error.message);
      return sendOk(res, data);
    })
  );

  return router;
}

module.exports = { createNotificationsRoutes };
