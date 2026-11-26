import { Router } from 'express';
import { StudentController } from '../controllers/student.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import { validateRequest } from '../middleware/validation.middleware';
import { joinClassSchema } from '../schemas/teacher.schemas';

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

export const studentRoutes = router;

