import { getDatabaseStatus } from '../config/db.js';

/**
 * GET /api/health
 * Confirms the Express server is reachable and reports live database status.
 */
export const getHealthStatus = (req, res, next) => {
  try {
    const database = getDatabaseStatus();

    res.status(200).json({
      status: 'ok',
      service: 'ChangeLens API',
      message: 'Backend server is running.',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Number(process.uptime().toFixed(2)),
      database,
    });
  } catch (error) {
    next(error);
  }
};
