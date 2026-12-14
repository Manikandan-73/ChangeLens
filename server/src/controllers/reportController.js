import {
  createSavedReport,
  deleteSavedReport,
  getSavedReportById,
  listSavedReports,
} from '../services/reportService.js';

/**
 * POST /api/reports
 * Saves a completed impact analysis report to MongoDB.
 */
export const saveReport = async (req, res, next) => {
  try {
    const report = await createSavedReport(req.body);

    res.status(201).json({
      status: 'ok',
      report,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/reports
 * Returns lightweight summaries of previously saved impact reports.
 */
export const getReports = async (req, res, next) => {
  try {
    const { limit, repository } = req.query || {};
    const reports = await listSavedReports({ limit, repository });

    res.status(200).json({
      status: 'ok',
      count: reports.length,
      reports,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/reports/:id
 * Returns the full saved impact report (including graph and diagnostics).
 */
export const getReportById = async (req, res, next) => {
  try {
    const report = await getSavedReportById(req.params.id);

    res.status(200).json({
      status: 'ok',
      report,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/reports/:id
 * Deletes a saved impact report from MongoDB.
 */
export const removeReportById = async (req, res, next) => {
  try {
    const result = await deleteSavedReport(req.params.id);

    res.status(200).json({
      status: 'ok',
      ...result,
    });
  } catch (error) {
    next(error);
  }
};
