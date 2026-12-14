import { Router } from 'express';
import {
  getReportById,
  getReports,
  removeReportById,
  saveReport,
} from '../controllers/reportController.js';

const router = Router();

router.post('/', saveReport);
router.get('/', getReports);
router.get('/:id', getReportById);
router.delete('/:id', removeReportById);

export default router;
