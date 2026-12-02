import { Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { ZodSchema, ZodError } from 'zod';

function formatZodIssues(error: ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.'),
    message: issue.message,
  }));
}

/**
 * Validate and sanitize request body using a Zod schema.
 */
export function validateRequest(schema: ZodSchema) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      req.body = await schema.parseAsync(req.body);
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const issues = formatZodIssues(error);
        res.status(400).json({
          success: false,
          message: issues[0]?.message || 'Validation error',
          errors: issues,
        });
        return;
      }
      next(error);
    }
  };
}

/**
 * Validate and coerce query parameters using a Zod schema cleanly.
 */
export function validateQuery(schema: ZodSchema) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parsed = await schema.parseAsync(req.query);
      req.query = parsed as typeof req.query;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const issues = formatZodIssues(error);
        res.status(400).json({
          success: false,
          message: issues[0]?.message || 'Invalid query parameters',
          errors: issues,
        });
        return;
      }
      next(error);
    }
  };
}

/**
 * Reject invalid MongoDB ObjectId route parameters early with HTTP 400.
 */
export function validateObjectIdParam(...paramNames: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    for (const name of paramNames) {
      const raw = req.params[name];
      const value = Array.isArray(raw) ? raw[0] : raw;
      if (!value || !Types.ObjectId.isValid(value)) {
        res.status(400).json({
          success: false,
          message: `Invalid ${name} format`,
        });
        return;
      }
    }
    next();
  };
}
