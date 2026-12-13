import { analyzeRepositoryImpact } from '../services/analysis/repoAnalysisService.js';

/**
 * POST /api/analysis
 * Validates repository coordinates and targetFile, then runs dependency graph
 * construction and reverse impact analysis.
 */
export const analyzeImpact = async (req, res, next) => {
  try {
    const { repoUrl, owner, repo, branch, targetFile } = req.body || {};

    const result = await analyzeRepositoryImpact({
      repoUrl,
      owner,
      repo,
      branch,
      targetFile,
    });

    res.status(200).json({
      status: 'ok',
      ...result,
    });
  } catch (error) {
    next(error);
  }
};
