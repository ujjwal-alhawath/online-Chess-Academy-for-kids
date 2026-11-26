import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import { validateRequest } from '../middleware/validation.middleware';
import { createTournamentSchema } from '../schemas/tournament.schemas';
import { TournamentController } from '../controllers/tournament.controller';

const router = Router();

// List & Create
router.get('/', requireAuth, TournamentController.list);
router.post(
  '/',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  validateRequest(createTournamentSchema),
  TournamentController.create
);

// Single tournament detail & lifecycle controls
router.get('/:id', requireAuth, TournamentController.getById);
router.post(
  '/:id/open-registration',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  TournamentController.openRegistration
);
router.post(
  '/:id/close-registration',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  TournamentController.closeRegistration
);
router.post(
  '/:id/start',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  TournamentController.start
);
router.post(
  '/:id/cancel',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  TournamentController.cancel
);

// Student registration
router.post(
  '/:id/register',
  requireAuth,
  requireRole('STUDENT'),
  TournamentController.register
);
router.post(
  '/:id/unregister',
  requireAuth,
  requireRole('STUDENT'),
  TournamentController.unregister
);

// Participants, Bracket, Matches & Standings
router.get('/:id/participants', requireAuth, TournamentController.getParticipants);
router.get('/:id/bracket', requireAuth, TournamentController.getBracket);
router.get('/:id/matches', requireAuth, TournamentController.getMatches);
router.post(
  '/:id/matches/:matchId/start',
  requireAuth,
  requireRole('STUDENT'),
  TournamentController.startMatchGame
);
router.get('/:id/standings', requireAuth, TournamentController.getStandings);

export const tournamentRoutes = router;
