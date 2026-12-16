const express = require('express');
const { normalizePhoneE164 } = require('../../config/env');
const {
  createSupabaseAuthClient,
  isSupabaseServerConfigured,
} = require('../../config/supabase');
const { AppError, asyncHandler, sendOk } = require('../../utils/apiResponse');
const {
  verifyEnvAdminCredentials,
  issueEnvAdminToken,
} = require('../../services/envAdminAuth');

function createAuthRoutes({
  repository,
  authMw,
  authClientFactory = createSupabaseAuthClient,
}) {
  const router = express.Router();

  // Admin Login: checks server .env credentials first (live reload on .env update),
  // then falls back to Supabase Auth + PostgreSQL RBAC when configured.
  router.post(
    '/admin/login',
    asyncHandler(async (req, res) => {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const rememberSession = req.body?.rememberSession !== false;

      if (!email || !password) {
        throw new AppError(400, 'INVALID_LOGIN_PAYLOAD', 'Email and password are required.');
      }

      const envCheck = verifyEnvAdminCredentials(email, password);
      if (envCheck.matched) {
        const session = issueEnvAdminToken({ rememberSession });
        return sendOk(res, {
          ...session,
          authMode: 'env_admin',
        });
      }

      if (isSupabaseServerConfigured()) {
        try {
          const { data, error } = await authClientFactory().auth.signInWithPassword({
            email,
            password,
          });
          if (!error && data?.session && data?.user) {
            const ctx = await repository.getOperatorAuthContext(data.user.id);
            if (!ctx.assignments || ctx.assignments.length === 0) {
              throw new AppError(
                403,
                'UNAUTHORIZED',
                'No active admin role assignments exist for this account.'
              );
            }
            return sendOk(res, {
              accessToken: data.session.access_token,
              expiresIn: data.session.expires_in,
              authMode: 'supabase',
              user: {
                id: data.user.id,
                email: ctx.profile?.email || data.user.email || email,
                fullName: ctx.profile?.full_name || 'Admin Operator',
                role: ctx.roleCodes?.[0] || 'super_admin',
                assignments: ctx.assignments,
                permissions: ctx.permissions,
              },
            });
          }
        } catch (err) {
          if (err instanceof AppError) throw err;
          // If Supabase DB tables are not initialized yet or credentials failed, fall through to 401
        }
      }

      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    })
  );

  // Request Phone OTP (forwarded to Supabase Auth — zero hardcoded OTPs)
  router.post(
    '/customer/otp',
    asyncHandler(async (req, res) => {
      const phone = normalizePhoneE164(req.body?.phone);
      if (!phone || phone.length < 10) {
        throw new AppError(400, 'INVALID_PHONE', 'Valid phone number is required.');
      }
      const { error } = await authClientFactory().auth.signInWithOtp({ phone });
      if (error) {
        throw new AppError(400, 'OTP_REQUEST_FAILED', error.message);
      }
      return sendOk(res, { sent: true, phone });
    })
  );

  // Verify Phone OTP & sync customer profile
  router.post(
    '/customer/verify',
    asyncHandler(async (req, res) => {
      const phone = normalizePhoneE164(req.body?.phone);
      const token = String(req.body?.token || '').trim();
      if (!phone || !token) {
        throw new AppError(400, 'INVALID_OTP_PAYLOAD', 'phone and OTP token are required.');
      }
      const { data, error } = await authClientFactory().auth.verifyOtp({
        phone,
        token,
        type: 'sms',
      });
      if (error || !data?.session || !data?.user) {
        throw new AppError(401, 'OTP_VERIFY_FAILED', error?.message || 'Invalid or expired OTP.');
      }
      const resolvedPhone = normalizePhoneE164(data.user.phone || phone) || phone;
      const customer = await repository.getOrCreateCustomerByPhone({
        phone: resolvedPhone,
        authUserId: data.user.id,
      });
      const loyalty = await repository.getLoyaltySummary(customer.id);
      return sendOk(res, {
        accessToken: data.session.access_token,
        expiresIn: data.session.expires_in,
        user: { id: data.user.id, phone: data.user.phone },
        customer,
        loyalty,
      });
    })
  );

  // Authoritative Session Inspection (never trusts client roles)
  router.get(
    '/me',
    authMw.requireAuth,
    asyncHandler(async (req, res) => {
      const loyalty = req.auth.customer
        ? await repository.getLoyaltySummary(req.auth.customer.id)
        : null;
      return sendOk(res, {
        userId: req.auth.user.id,
        email: req.auth.user.email || null,
        phone: req.auth.user.phone || null,
        profile: req.auth.profile,
        roles: req.auth.roleCodes,
        permissions: req.auth.permissions,
        assignments: req.auth.assignments,
        customer: req.auth.customer,
        loyalty,
      });
    })
  );

  return router;
}

module.exports = { createAuthRoutes };
