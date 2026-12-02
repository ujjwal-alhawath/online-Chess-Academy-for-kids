import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { gameplayRateLimiter } from '../middleware/rateLimit.middleware';
import {
  validateObjectIdParam,
  validateQuery,
  validateRequest,
} from '../middleware/validation.middleware';
import {
  createGameSchema,
  gameHistoryQuerySchema,
  makeMoveSchema,
} from '../schemas/game.schemas';
import { GameController } from '../controllers/game.controller';

const router = Router();

// 1. Create a new game
router.post(
  '/',
  requireAuth,
  gameplayRateLimiter,
  validateRequest(createGameSchema),
  GameController.createGame
);

// 2. Fetch authenticated user's game history (placed before /:gameId)
router.get('/history', requireAuth, validateQuery(gameHistoryQuerySchema), GameController.getHistory);

// 3. Fetch specific game by ID
router.get('/:gameId', requireAuth, validateObjectIdParam('gameId'), GameController.getGame);

// 4. Submit an authoritative move
router.post(
  '/:gameId/moves',
  requireAuth,
  gameplayRateLimiter,
  validateObjectIdParam('gameId'),
  validateRequest(makeMoveSchema),
  GameController.makeMove
);

// 5. Resign an active game
router.post(
  '/:gameId/resign',
  requireAuth,
  gameplayRateLimiter,
  validateObjectIdParam('gameId'),
  GameController.resign
);

export const gameRoutes = router;
