const express = require('express');
const { asyncHandler, sendOk } = require('../../utils/apiResponse');

function createNotificationsRoutes({ repository, authMw }) {
  const router = express.Router();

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
