import { AppError } from '../utils/AppError.js';

export function notFoundHandler(req, res, next) {
  next(new AppError(`Route ${req.method} ${req.originalUrl} not found`, 404, 'NOT_FOUND'));
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'An unexpected error occurred';
  let details = err.details || undefined;

  if (err.name === 'ValidationError') {
    statusCode = 400;
    code = 'MONGOOSE_VALIDATION_ERROR';
    details = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    message = details[0]?.message || 'Validation failed';
  } else if (err.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_RESOURCE';
    const fields = Object.keys(err.keyPattern || {});
    message = fields.length
      ? `Resource with this ${fields.join(', ')} already exists`
      : 'Duplicate resource';
  } else if (err.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_IDENTIFIER';
    message = `Invalid ${err.path || 'identifier'}`;
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Malformed JSON request body';
  }

  if (statusCode >= 500 && process.env.NODE_ENV === 'production') {
    message = 'Internal server error';
  }

  if (statusCode >= 500 && process.env.NODE_ENV !== 'test') {
    console.error('[TradeGate Error]', err);
  }

  res.status(statusCode).json({
    message,
    code,
    ...(details ? { errors: details } : {}),
  });
}
