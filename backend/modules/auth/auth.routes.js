const express = require('express');
const { z } = require('zod');
const { normalizePhoneE164 } = require('../../config/env');
const {
  createSupabaseAuthClient,
  getSupabaseAdmin,
  isSupabaseServerConfigured,
} = require('../../config/supabase');
const { AppError, asyncHandler, sendOk } = require('../../utils/apiResponse');
const {
  verifyEnvAdminCredentials,
  issueEnvAdminToken,
} = require('../../services/envAdminAuth');

const customerRegisterSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required (min 2 characters).').max(120),
  email: z.string().trim().email('Enter a valid email address.'),
  phone: z.string().trim().min(10, 'Enter a valid 10-digit mobile number.').max(20),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
});

const customerLoginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.').max(128),
});

function createAuthRoutes({
  repository,
  authMw,
  authClientFactory = createSupabaseAuthClient,
  adminAuthClientFactory = getSupabaseAdmin,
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

  // Customer Registration with Email + Password (instant session, zero Twilio SMS dependency)
  router.post(
    '/customer/register',
    asyncHandler(async (req, res) => {
      const parsed = customerRegisterSchema.parse(req.body || {});
      const email = parsed.email.toLowerCase();
      const phone = normalizePhoneE164(parsed.phone);
      if (!phone || phone.length < 10) {
        throw new AppError(400, 'INVALID_PHONE', 'Valid 10-digit mobile number is required.');
      }

      if (typeof repository.findCustomerByPhone === 'function') {
        const existingPhone = await repository.findCustomerByPhone(phone);
        if (existingPhone && existingPhone.auth_user_id) {
          throw new AppError(
            409,
            'PHONE_ALREADY_REGISTERED',
            'This mobile number is already linked to a registered account. Please sign in.'
          );
        }
      }
      if (typeof repository.findCustomerByEmail === 'function') {
        const existingEmail = await repository.findCustomerByEmail(email);
        if (existingEmail && existingEmail.auth_user_id) {
          throw new AppError(
            409,
            'EMAIL_ALREADY_REGISTERED',
            'This email address is already registered. Please sign in.'
          );
        }
      }

      const adminClient = adminAuthClientFactory();
      const { data: createdData, error: createError } =
        await adminClient.auth.admin.createUser({
          email,
          password: parsed.password,
          email_confirm: true,
          user_metadata: {
            full_name: parsed.fullName,
            phone,
          },
        });

      if (createError || !createdData?.user) {
        const msg = createError?.message || 'Unable to create customer account.';
        if (/already.*registered|exists/i.test(msg)) {
          throw new AppError(
            409,
            'EMAIL_ALREADY_REGISTERED',
            'An account with this email already exists. Please sign in.'
          );
        }
        throw new AppError(400, 'REGISTRATION_FAILED', msg);
      }

      const { data: loginData, error: loginError } =
        await authClientFactory().auth.signInWithPassword({
          email,
          password: parsed.password,
        });

      if (loginError || !loginData?.session || !loginData?.user) {
        throw new AppError(
          500,
          'SESSION_INIT_FAILED',
          loginError?.message || 'Account created, but session initialization failed. Please sign in.'
        );
      }

      const customer = await repository.getOrCreateCustomerByPhone({
        phone,
        authUserId: loginData.user.id,
        fullName: parsed.fullName,
        email,
      });
      const loyalty = await repository.getLoyaltySummary(customer.id);

      return sendOk(
        res,
        {
          accessToken: loginData.session.access_token,
          expiresIn: loginData.session.expires_in,
          user: {
            id: loginData.user.id,
            email: loginData.user.email || email,
            phone: customer.phone || phone,
          },
          customer,
          loyalty,
        },
        201
      );
    })
  );

  // Customer Login with Email + Password
  router.post(
    '/customer/login',
    asyncHandler(async (req, res) => {
      const parsed = customerLoginSchema.parse(req.body || {});
      const email = parsed.email.toLowerCase();

      const { data, error } = await authClientFactory().auth.signInWithPassword({
        email,
        password: parsed.password,
      });

      if (error || !data?.session || !data?.user) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      const metaPhone = normalizePhoneE164(
        data.user.user_metadata?.phone || data.user.phone || ''
      );
      let customer = null;
      const ctx = await repository.getOperatorAuthContext(data.user.id).catch(() => null);
      if (ctx?.customer) {
        customer = ctx.customer;
      } else if (!metaPhone && typeof repository.findCustomerByEmail === 'function') {
        customer = await repository.findCustomerByEmail(email);
      }

      if (!customer) {
        customer = await repository.getOrCreateCustomerByPhone({
          phone: metaPhone,
          authUserId: data.user.id,
          fullName: String(data.user.user_metadata?.full_name || '').trim(),
          email: data.user.email || email,
        });
      }

      const loyalty = await repository.getLoyaltySummary(customer.id);

      return sendOk(res, {
        accessToken: data.session.access_token,
        expiresIn: data.session.expires_in,
        user: {
          id: data.user.id,
          email: data.user.email || email,
          phone: customer.phone || metaPhone || null,
        },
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
