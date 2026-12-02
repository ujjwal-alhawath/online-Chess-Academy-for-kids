import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import {
  gameplayRateLimiter,
  publicReadLimiter,
} from '../middleware/rateLimit.middleware';
import {
  validateObjectIdParam,
  validateQuery,
  validateRequest,
} from '../middleware/validation.middleware';
import {
  createTournamentSchema,
  tournamentQuerySchema,
} from '../schemas/tournament.schemas';
import { TournamentController } from '../controllers/tournament.controller';

const router = Router();

// List & Create
router.get(
  '/',
  requireAuth,
  publicReadLimiter,
  validateQuery(tournamentQuerySchema),
  TournamentController.list
);
router.post(
  '/',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  validateRequest(createTournamentSchema),
  TournamentController.create
);

// Single tournament detail & lifecycle controls
router.get('/:id', requireAuth, validateObjectIdParam('id'), TournamentController.getById);
router.post(
  '/:id/open-registration',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  validateObjectIdParam('id'),
  TournamentController.openRegistration
);
router.post(
  '/:id/close-registration',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  validateObjectIdParam('id'),
  TournamentController.closeRegistration
);
router.post(
  '/:id/start',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  validateObjectIdParam('id'),
  TournamentController.start
);
router.post(
  '/:id/cancel',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  validateObjectIdParam('id'),
  TournamentController.cancel
);

// Student registration
router.post(
  '/:id/register',
  requireAuth,
  requireRole('STUDENT'),
  gameplayRateLimiter,
  validateObjectIdParam('id'),
  TournamentController.register
);
router.post(
  '/:id/unregister',
  requireAuth,
  requireRole('STUDENT'),
  gameplayRateLimiter,
  validateObjectIdParam('id'),
  TournamentController.unregister
);

// Participants, Bracket, Matches & Standings
router.get('/:id/participants', requireAuth, validateObjectIdParam('id'), TournamentController.getParticipants);
router.get('/:id/bracket', requireAuth, validateObjectIdParam('id'), TournamentController.getBracket);
router.get('/:id/matches', requireAuth, validateObjectIdParam('id'), TournamentController.getMatches);
router.post(
  '/:id/matches/:matchId/start',
  requireAuth,
  requireRole('STUDENT'),
  gameplayRateLimiter,
  validateObjectIdParam('id', 'matchId'),
  TournamentController.startMatchGame
);
router.get('/:id/standings', requireAuth, validateObjectIdParam('id'), TournamentController.getStandings);

export const tournamentRoutes = router;
