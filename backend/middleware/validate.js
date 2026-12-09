import { AppError } from '../utils/AppError.js';

/**
 * Validates req.body, req.params, and/or req.query using Zod schemas.
 * Stores parsed/coerced data in req.validated while keeping req.body updated.
 */
export function validate(schemas) {
  return (req, res, next) => {
    const errors = [];
    req.validated = {};

    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          errors.push({
            location: part,
            field: issue.path.join('.') || part,
            message: issue.message,
          });
        }
      } else {
        req.validated[part] = result.data;
        if (part === 'body') {
          req.body = result.data;
        }
      }
    }

    if (errors.length > 0) {
      return next(new AppError(errors[0].message, 400, 'VALIDATION_ERROR', errors));
    }

    next();
  };
}
