import { parseGitHubRepoUrl } from '../utils/githubUrlValidator.js';
import {
  fetchFileContent,
  inspectPublicRepository,
} from '../services/githubService.js';

/**
 * POST /api/repos/inspect
 * Validates a public GitHub repository URL, fetches its metadata and default branch,
 * and returns the filtered list of JS/TS source files.
 */
export const inspectRepository = async (req, res, next) => {
  try {
    const { repoUrl } = req.body || {};
    const { owner, repo } = parseGitHubRepoUrl(repoUrl);

    const result = await inspectPublicRepository(owner, repo);

    res.status(200).json({
      status: 'ok',
      ...result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/repos/file?owner=...&repo=...&path=...&ref=...
 * Fetches and returns the decoded source text of a single repository file.
 */
export const getRepositoryFile = async (req, res, next) => {
  try {
    const { owner, repo, path, ref } = req.query;

    const { file, rateLimit, cached } = await fetchFileContent({
      owner,
      repo,
      path,
      ref,
    });

    res.status(200).json({
      status: 'ok',
      file,
      rateLimit,
      cached,
    });
  } catch (error) {
    next(error);
  }
};
