import { Request, Response, NextFunction } from 'express';

export function notFoundHandler(req: Request, res: Response, _next: NextFunction): void {
  const safePath = req.originalUrl ? req.originalUrl.split('?')[0] : req.path;
  res.status(404).json({
    success: false,
    message: `Resource not found: ${req.method} ${safePath}`,
    ...(req.requestId ? { requestId: req.requestId } : {}),
  });
}
