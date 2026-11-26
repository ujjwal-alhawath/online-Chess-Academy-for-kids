import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { ParentController } from '../controllers/parent.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import { validateRequest } from '../middleware/validation.middleware';
import { linkParentSchema } from '../schemas/auth.schemas';

const router = Router();

// All parent ecosystem endpoints strictly require authenticated PARENT role
router.use(requireAuth, requireRole('PARENT'));

router.get('/dashboard', ParentController.getDashboard);
router.get('/children', ParentController.getChildren);
router.post('/children/link', validateRequest(linkParentSchema), AuthController.linkParent);
router.get('/children/:studentId', ParentController.getChildDetail);
router.delete('/children/:studentId', ParentController.unlinkChild);

export const parentRoutes = router;
