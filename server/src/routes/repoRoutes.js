import { Router } from 'express';
import {
  getRepositoryFile,
  inspectRepository,
} from '../controllers/repoController.js';

const router = Router();

router.post('/inspect', inspectRepository);
router.get('/file', getRepositoryFile);

export default router;
