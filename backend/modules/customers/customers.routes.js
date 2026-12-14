const express = require('express');
const { AppError, asyncHandler, sendOk } = require('../../utils/apiResponse');

function createCustomersRoutes({ repository, authMw }) {
  const router = express.Router();

  router.get(
    '/me',
    authMw.requireCustomer,
    asyncHandler(async (req, res) => {
      const loyalty = await repository.getLoyaltySummary(req.auth.customer.id);
      return sendOk(res, { customer: req.auth.customer, loyalty });
    })
  );

  router.patch(
    '/me',
    authMw.requireCustomer,
    asyncHandler(async (req, res) => {
      const patch = {};
      if (req.body?.fullName !== undefined) patch.full_name = String(req.body.fullName).trim();
      if (req.body?.email !== undefined) patch.email = String(req.body.email).trim() || null;
      const updated = await repository.updateCustomerProfile(req.auth.customer.id, patch);
      return sendOk(res, updated);
    })
  );

  router.get(
    '/me/addresses',
    authMw.requireCustomer,
    asyncHandler(async (req, res) => {
      const addresses = await repository.listCustomerAddresses(req.auth.customer.id);
      return sendOk(res, addresses);
    })
  );

  router.post(
    '/me/addresses',
    authMw.requireCustomer,
    asyncHandler(async (req, res) => {
      const { address_line, area, city, pincode, label, recipient_name, recipient_phone, landmark, is_default } =
        req.body || {};
      if (!address_line || String(address_line).trim().length < 4) {
        throw new AppError(400, 'INVALID_ADDRESS', 'address_line is required.');
      }
      const created = await repository.createCustomerAddress(req.auth.customer.id, {
        label: ['Home', 'Office', 'Other'].includes(label) ? label : 'Home',
        recipient_name: recipient_name || req.auth.customer.full_name || '',
        recipient_phone: recipient_phone || req.auth.customer.phone || '',
        address_line: String(address_line).trim(),
        area: String(area || '').trim(),
        city: String(city || 'Lucknow').trim(),
        landmark: landmark ? String(landmark).trim() : null,
        pincode: String(pincode || '').trim(),
        is_default: Boolean(is_default),
      });
      return sendOk(res, created, 201);
    })
  );

  router.delete(
    '/me/addresses/:addressId',
    authMw.requireCustomer,
    asyncHandler(async (req, res) => {
      await repository.deleteCustomerAddress(req.auth.customer.id, req.params.addressId);
      return sendOk(res, { deleted: true });
    })
  );

  return router;
}

module.exports = { createCustomersRoutes };
