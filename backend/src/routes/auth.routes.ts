import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import { validateRequest } from '../middleware/validation.middleware';
import { authRateLimiter } from '../middleware/rateLimit.middleware';
import {
  registerSchema,
  loginSchema,
  linkParentSchema,
} from '../schemas/auth.schemas';

const router = Router();

// Public Authentication Routes (brute-force rate-limited)
router.post(
  '/register',
  authRateLimiter,
  validateRequest(registerSchema),
  AuthController.register
);

router.post(
  '/login',
  authRateLimiter,
  validateRequest(loginSchema),
  AuthController.login
);

router.post('/logout', AuthController.logout);

// Protected Authentication Routes
router.get('/me', requireAuth, AuthController.me);

router.post(
  '/link-parent',
  requireAuth,
  requireRole('PARENT'),
  authRateLimiter,
  validateRequest(linkParentSchema),
  AuthController.linkParent
);

export const authRoutes = router;
