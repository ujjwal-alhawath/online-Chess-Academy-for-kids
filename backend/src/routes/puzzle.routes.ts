import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import {
  gameplayRateLimiter,
  publicReadLimiter,
} from '../middleware/rateLimit.middleware';
import {
  validateObjectIdParam,
  validateQuery,
  validateRequest,
} from '../middleware/validation.middleware';
import { puzzleMoveSchema, puzzleQuerySchema, paginationQuerySchema } from '../schemas/puzzle.schemas';
import { PuzzleController } from '../controllers/puzzle.controller';

const router = Router();

// 1. List published puzzles (validated + capped pagination)
router.get('/', publicReadLimiter, validateQuery(puzzleQuerySchema), PuzzleController.getPuzzles);

// 2. Fetch authenticated student's puzzle attempts (placed before /:puzzleId)
router.get('/my-attempts', requireAuth, validateQuery(paginationQuerySchema), PuzzleController.getMyAttempts);

// 3. Fetch single puzzle detail
router.get('/:puzzleId', publicReadLimiter, validateObjectIdParam('puzzleId'), PuzzleController.getPuzzle);

// 4. Initialize puzzle attempt
router.post(
  '/:puzzleId/start',
  requireAuth,
  gameplayRateLimiter,
  validateObjectIdParam('puzzleId'),
  PuzzleController.startAttempt
);

// 5. Submit move for authoritative solution check
router.post(
  '/attempts/:attemptId/move',
  requireAuth,
  gameplayRateLimiter,
  validateObjectIdParam('attemptId'),
  validateRequest(puzzleMoveSchema),
  PuzzleController.submitMove
);

// 6. Request progressive hint
router.post(
  '/attempts/:attemptId/hint',
  requireAuth,
  gameplayRateLimiter,
  validateObjectIdParam('attemptId'),
  PuzzleController.useHint
);

export const puzzleRoutes = router;
