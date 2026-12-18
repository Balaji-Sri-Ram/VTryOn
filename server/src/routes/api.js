import { Router } from 'express';
import { getHealth } from '../controllers/healthController.js';
import { getTryonImage, getTryonStatus, startTryon } from '../controllers/tryonController.js';
import { tryonRateLimiter } from '../middleware/rateLimiter.js';
import { uploadMiddleware } from '../middleware/upload.js';

const router = Router();

router.get('/health', getHealth);

router.post(
  '/tryon',
  tryonRateLimiter,
  uploadMiddleware.fields([
    { name: 'person', maxCount: 1 },
    { name: 'outfit', maxCount: 1 },
    { name: 'items', maxCount: 9 },
  ]),
  startTryon
);

router.get('/tryon/:taskId/status', getTryonStatus);
router.get('/tryon/:taskId/image', getTryonImage);

export default router;
