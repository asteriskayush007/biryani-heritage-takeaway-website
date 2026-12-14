const express = require('express');
const {
  validateCreateOrder,
  validateVerifyPayment,
} = require('../middleware/validateOrder');
const { verifyPrinterApiKey } = require('../middleware/auth');

function createLegacyOrderRoutes(legacyController) {
  const router = express.Router();

  router.post('/create', validateCreateOrder, legacyController.createOrder);
  router.post('/verify', validateVerifyPayment, legacyController.verifyPayment);
  router.get('/unprinted', verifyPrinterApiKey, legacyController.getUnprintedOrders);
  router.post('/mark-printed', verifyPrinterApiKey, legacyController.markOrderPrinted);
  router.post('/my-orders', legacyController.getOrdersByIds);

  return router;
}

module.exports = { createLegacyOrderRoutes };
