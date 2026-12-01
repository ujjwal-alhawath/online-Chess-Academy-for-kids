import { Router } from 'express';
import { TeacherController } from '../controllers/teacher.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import { validateRequest } from '../middleware/validation.middleware';
import {
  addStudentToClassSchema,
  createAssignmentSchema,
  createClassSchema,
  updateAssignmentSchema,
  updateClassSchema,
} from '../schemas/teacher.schemas';

const router = Router();

// All teacher ecosystem endpoints strictly require authenticated TEACHER role
router.use(requireAuth, requireRole('TEACHER'));

router.get('/dashboard', TeacherController.getDashboard);
router.get('/curriculum', TeacherController.getCurriculumOptions);

// Class management
router.get('/classes', TeacherController.listClasses);
router.post('/classes', validateRequest(createClassSchema), TeacherController.createClass);
router.get('/classes/:id', TeacherController.getClassDetail);
router.patch('/classes/:id', validateRequest(updateClassSchema), TeacherController.updateClass);
router.delete('/classes/:id', TeacherController.archiveClass);

router.post(
  '/classes/:id/students',
  validateRequest(addStudentToClassSchema),
  TeacherController.addStudentToClass
);
router.delete('/classes/:id/students/:studentId', TeacherController.removeStudentFromClass);

// Teacher-scoped student progress view & ML monitoring
router.get('/students/:studentId', TeacherController.getStudentDetail);
router.get('/ml-monitoring', TeacherController.getMlMonitoring);

// Assignments
router.get('/assignments', TeacherController.listAssignments);
router.post(
  '/assignments',
  validateRequest(createAssignmentSchema),
  TeacherController.createAssignment
);
router.get('/assignments/:id', TeacherController.getAssignmentDetail);
router.patch(
  '/assignments/:id',
  validateRequest(updateAssignmentSchema),
  TeacherController.updateAssignment
);
router.delete('/assignments/:id', TeacherController.deleteAssignment);

export const teacherRoutes = router;
