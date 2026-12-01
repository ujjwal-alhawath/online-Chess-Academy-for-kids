import { Router } from 'express';
import { StudentController } from '../controllers/student.controller';
import { AdaptiveController } from '../controllers/adaptive.controller';
import { EngagementController } from '../controllers/engagement.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import { validateRequest } from '../middleware/validation.middleware';
import { joinClassSchema } from '../schemas/teacher.schemas';
import { submitReflectionSchema } from '../schemas/engagement.schemas';

const router = Router();

// Student-only protected routes
router.get('/dashboard', requireAuth, requireRole('STUDENT'), StudentController.getDashboard);
router.get('/daily-challenge', requireAuth, requireRole('STUDENT'), StudentController.getDailyChallenge);

// Student classes & class assignments
router.get('/classes', requireAuth, requireRole('STUDENT'), StudentController.getClasses);
router.post(
  '/classes/join',
  requireAuth,
  requireRole('STUDENT'),
  validateRequest(joinClassSchema),
  StudentController.joinClass
);
router.post('/classes/:id/leave', requireAuth, requireRole('STUDENT'), StudentController.leaveClass);
router.get('/assignments', requireAuth, requireRole('STUDENT'), StudentController.getAssignments);

// Adaptive learning & personalization engine (student-scoped, server-authoritative)
router.get('/adaptive/next', requireAuth, requireRole('STUDENT'), AdaptiveController.getNext);
router.get(
  '/adaptive/recommendations',
  requireAuth,
  requireRole('STUDENT'),
  AdaptiveController.getRecommendations
);
router.get('/adaptive/mastery', requireAuth, requireRole('STUDENT'), AdaptiveController.getMastery);
router.get(
  '/adaptive/weaknesses',
  requireAuth,
  requireRole('STUDENT'),
  AdaptiveController.getWeaknesses
);
router.get(
  '/adaptive/learning-path',
  requireAuth,
  requireRole('STUDENT'),
  AdaptiveController.getLearningPath
);
router.get('/adaptive/taxonomy', requireAuth, requireRole('STUDENT'), AdaptiveController.getTaxonomy);

// Privacy-first learning engagement signals & voluntary self-reflection (student-scoped)
router.post(
  '/engagement/reflection',
  requireAuth,
  requireRole('STUDENT'),
  validateRequest(submitReflectionSchema),
  EngagementController.submitReflection
);
router.get(
  '/engagement/current',
  requireAuth,
  requireRole('STUDENT'),
  EngagementController.getCurrent
);
router.get(
  '/engagement/history',
  requireAuth,
  requireRole('STUDENT'),
  EngagementController.getHistory
);

export const studentRoutes = router;

