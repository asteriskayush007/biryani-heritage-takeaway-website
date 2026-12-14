const { ZodError } = require('zod');
const { AppError, sendError } = require('../utils/apiResponse');

function notFoundHandler(req, res) {
  return sendError(res, 404, 'ROUTE_NOT_FOUND', `Route not found: ${req.method} ${req.originalUrl}`);
}

function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Invalid request payload.',
      err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }))
    );
  }

  if (err && err.type === 'entity.parse.failed') {
    return sendError(res, 400, 'INVALID_JSON', 'Malformed JSON body.');
  }

  if (err && (err.dbCode === 'PGRST205' || err.dbCode === '42P01')) {
    return sendError(
      res,
      503,
      'DATABASE_SCHEMA_NOT_INITIALIZED',
      'Supabase database tables are not initialized yet (migrations 0001–0013 pending).'
    );
  }

  console.error('❌ Unhandled backend error:', err);
  return sendError(res, 500, 'INTERNAL_ERROR', 'Internal server error.');
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
