import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

/**
 * Shared Axios instance configured from VITE_API_URL so all API modules
 * reuse the same base URL, timeout, and JSON headers.
 */
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 8000,
  headers: {
    'Content-Type': 'application/json',
  },
});

/**
 * Calls GET /api/health to verify backend reachability and database status.
 */
export const fetchHealthStatus = async () => {
  const response = await apiClient.get('/health');
  return response.data;
};

export default apiClient;
