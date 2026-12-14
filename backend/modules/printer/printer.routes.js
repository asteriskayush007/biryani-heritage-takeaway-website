const express = require('express');
const { verifyPrinterApiKey } = require('../../middleware/auth');
const { AppError, asyncHandler, sendOk } = require('../../utils/apiResponse');

function createPrinterRoutes({ repository }) {
  const router = express.Router();

  router.use(verifyPrinterApiKey);

  router.get(
    '/unprinted',
    asyncHandler(async (req, res) => {
      const jobs = await repository.listUnprintedJobs({
        outletIds: req.printerOutletIds,
      });
      return sendOk(res, {
        count: jobs.length,
        jobs: jobs.map((j) => j.payload_snapshot),
      });
    })
  );

  router.post(
    '/mark-printed',
    asyncHandler(async (req, res) => {
      const orderNumber = req.body?.orderId || req.body?.orderNumber;
      const status = req.body?.status === 'failed' ? 'failed' : 'printed';
      const lastError = req.body?.error || null;
      if (!orderNumber) {
        throw new AppError(400, 'ORDER_ID_REQUIRED', 'orderId is required.');
      }

      const existing = await repository.getOrderByNumber(orderNumber);
      if (!existing) {
        throw new AppError(404, 'ORDER_NOT_FOUND', `Order ${orderNumber} not found.`);
      }
      if (
        Array.isArray(req.printerOutletIds) &&
        req.printerOutletIds.length > 0 &&
        !req.printerOutletIds.includes(existing.outlet_id)
      ) {
        throw new AppError(403, 'FORBIDDEN_OUTLET', 'Printer is not authorized for this outlet.');
      }

      const updated = await repository.markPrinterJobStatus({
        orderNumber,
        status,
        lastError,
      });
      if (!updated) {
        throw new AppError(404, 'PRINT_JOB_NOT_FOUND', `No print job found for ${orderNumber}.`);
      }

      return sendOk(res, {
        orderId: orderNumber,
        status: updated.status,
        attempts: updated.attempts,
      });
    })
  );

  return router;
}

module.exports = { createPrinterRoutes };
