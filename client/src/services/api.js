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

export default apiClient;
