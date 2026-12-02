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
import { lessonQuerySchema, lessonStepAnswerSchema } from '../schemas/lesson.schemas';
import { LessonController } from '../controllers/lesson.controller';

const router = Router();

// 1. Fetch published curriculum with unlocking state
router.get('/', publicReadLimiter, validateQuery(lessonQuerySchema), LessonController.getLessons);

// 2. Fetch single lesson detail
router.get('/:lessonId', publicReadLimiter, validateObjectIdParam('lessonId'), LessonController.getLesson);

// 3. Start or resume a lesson
router.post(
  '/:lessonId/start',
  requireAuth,
  gameplayRateLimiter,
  validateObjectIdParam('lessonId'),
  LessonController.startLesson
);

// 4. Submit answer for a lesson step
router.post(
  '/:lessonId/steps/:stepNumber',
  requireAuth,
  gameplayRateLimiter,
  validateObjectIdParam('lessonId'),
  validateRequest(lessonStepAnswerSchema),
  LessonController.submitStep
);

// 5. Complete lesson and claim XP
router.post(
  '/:lessonId/complete',
  requireAuth,
  gameplayRateLimiter,
  validateObjectIdParam('lessonId'),
  LessonController.completeLesson
);

export const lessonRoutes = router;
