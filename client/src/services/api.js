import axios from 'axios';

const API_BASE_URL =
  import.meta.env?.VITE_API_URL || 'http://localhost:5000/api';

/**
 * Shared Axios instance configured from VITE_API_URL so all API modules
 * reuse the same base URL, timeout, and JSON headers.
 */
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Returns true when an Axios request was intentionally aborted via AbortController.
 */
export const isRequestCanceled = (error) => axios.isCancel(error);

/**
 * Calls GET /api/health to verify backend reachability and database status.
 */
export const fetchHealthStatus = async () => {
  const response = await apiClient.get('/health');
  return response.data;
};

/**
 * Sends a public GitHub repository URL to the backend for validation,
 * metadata retrieval, and filtered JS/TS file tree extraction.
 */
export const inspectRepository = async (repoUrl, { signal } = {}) => {
  const response = await apiClient.post(
    '/repos/inspect',
    { repoUrl },
    { timeout: 25000, signal }
  );
  return response.data;
};

/**
 * Fetches the decoded source text of a single file from the inspected repository.
 */
export const fetchRepositoryFile = async (
  { owner, repo, path, ref },
  { signal } = {}
) => {
  const response = await apiClient.get('/repos/file', {
    params: { owner, repo, path, ref },
    timeout: 20000,
    signal,
  });
  return response.data;
};

/**
 * Runs AST dependency extraction and reverse impact analysis for a target file.
 */
export const analyzeFileImpact = async (
  { owner, repo, branch, targetFile },
  { signal } = {}
) => {
  const response = await apiClient.post(
    '/analysis',
    { owner, repo, branch, targetFile },
    { timeout: 60000, signal }
  );
  return response.data;
};

/**
 * Persists a completed impact analysis report to MongoDB.
 */
export const saveImpactReport = async (
  { analysisData, repository },
  { signal } = {}
) => {
  const activeRepo = repository || analysisData?.repository;
  const payload = {
    repository: activeRepo,
    branch: analysisData?.branch || activeRepo?.defaultBranch,
    targetFile: analysisData?.targetFile || analysisData?.impact?.targetFile,
    impact: analysisData?.impact,
    graph: analysisData?.graph,
    diagnostics: analysisData?.diagnostics,
    completeness: analysisData?.completeness,
    warnings: analysisData?.warnings,
  };

  const response = await apiClient.post('/reports', payload, {
    timeout: 20000,
    signal,
  });
  return response.data;
};

/**
 * Fetches summaries of previously saved impact reports from MongoDB.
 */
export const fetchSavedReports = async ({ limit = 30 } = {}, { signal } = {}) => {
  const response = await apiClient.get('/reports', {
    params: { limit },
    timeout: 15000,
    signal,
  });
  return response.data;
};

/**
 * Fetches a full saved impact report (including graph & diagnostics) by ID.
 */
export const fetchSavedReportById = async (reportId, { signal } = {}) => {
  const response = await apiClient.get(
    `/reports/${encodeURIComponent(reportId)}`,
    { timeout: 15000, signal }
  );
  return response.data;
};

/**
 * Deletes a saved impact report by ID.
 */
export const deleteSavedReportById = async (reportId, { signal } = {}) => {
  const response = await apiClient.delete(
    `/reports/${encodeURIComponent(reportId)}`,
    { timeout: 15000, signal }
  );
  return response.data;
};

export default apiClient;
