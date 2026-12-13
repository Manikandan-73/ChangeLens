import { Router } from 'express';
import { analyzeImpact } from '../controllers/analysisController.js';

const router = Router();

router.post('/', analyzeImpact);

export default router;
