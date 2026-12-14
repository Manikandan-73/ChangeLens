import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import apiClient, {
  analyzeFileImpact,
  deleteSavedReportById,
  fetchRepositoryFile,
  fetchSavedReportById,
  fetchSavedReports,
  inspectRepository,
  isRequestCanceled,
  saveImpactReport,
} from '../src/services/api.js';

describe('client API request cancellation', () => {
  it('cancels inspectRepository when AbortController aborts', async () => {
    const originalAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = (config) =>
      new Promise((_, reject) => {
        if (config.signal?.aborted) {
          const err = new Error('canceled');
          err.name = 'CanceledError';
          err.code = 'ERR_CANCELED';
          err.__CANCEL__ = true;
          reject(err);
          return;
        }
        config.signal?.addEventListener('abort', () => {
          const err = new Error('canceled');
          err.name = 'CanceledError';
          err.code = 'ERR_CANCELED';
          err.__CANCEL__ = true;
          reject(err);
        });
      });

    try {
      const controller = new AbortController();
      const promise = inspectRepository('https://github.com/expressjs/cors', {
        signal: controller.signal,
      });
      controller.abort();

      await assert.rejects(promise, (err) => isRequestCanceled(err) === true);
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });

  it('cancels fetchRepositoryFile when AbortController aborts', async () => {
    const originalAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = (config) =>
      new Promise((_, reject) => {
        config.signal?.addEventListener('abort', () => {
          const err = new Error('canceled');
          err.name = 'CanceledError';
          err.code = 'ERR_CANCELED';
          err.__CANCEL__ = true;
          reject(err);
        });
      });

    try {
      const controller = new AbortController();
      const promise = fetchRepositoryFile(
        { owner: 'expressjs', repo: 'cors', path: 'lib/index.js', ref: 'master' },
        { signal: controller.signal }
      );
      controller.abort();

      await assert.rejects(promise, (err) => isRequestCanceled(err) === true);
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });

  it('cancels analyzeFileImpact when AbortController aborts', async () => {
    const originalAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = (config) =>
      new Promise((_, reject) => {
        config.signal?.addEventListener('abort', () => {
          const err = new Error('canceled');
          err.name = 'CanceledError';
          err.code = 'ERR_CANCELED';
          err.__CANCEL__ = true;
          reject(err);
        });
      });

    try {
      const controller = new AbortController();
      const promise = analyzeFileImpact(
        {
          owner: 'expressjs',
          repo: 'cors',
          branch: 'master',
          targetFile: 'lib/index.js',
        },
        { signal: controller.signal }
      );
      controller.abort();

      await assert.rejects(promise, (err) => isRequestCanceled(err) === true);
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });

  it('sends expected payload for saveImpactReport and fetches/deletes saved reports', async () => {
    const originalAdapter = apiClient.defaults.adapter;
    const calls = [];

    apiClient.defaults.adapter = async (config) => {
      calls.push({
        method: config.method,
        url: config.url,
        data: config.data ? JSON.parse(config.data) : null,
      });

      return {
        data: { status: 'ok', report: { id: 'rep-1' }, reports: [] },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    };

    try {
      await saveImpactReport({
        repository: { owner: 'expressjs', repo: 'cors', defaultBranch: 'master' },
        analysisData: {
          branch: 'master',
          targetFile: 'lib/index.js',
          impact: { targetFile: 'lib/index.js', directDependents: [] },
          graph: { nodes: ['lib/index.js'], edges: [] },
          diagnostics: {},
          completeness: { isComplete: true },
          warnings: [],
        },
      });
      await fetchSavedReports({ limit: 15 });
      await fetchSavedReportById('rep-1');
      await deleteSavedReportById('rep-1');

      assert.equal(calls.length, 4);
      assert.equal(calls[0].method, 'post');
      assert.equal(calls[0].url, '/reports');
      assert.equal(calls[0].data.targetFile, 'lib/index.js');
      assert.equal(calls[1].method, 'get');
      assert.equal(calls[1].url, '/reports');
      assert.equal(calls[2].method, 'get');
      assert.equal(calls[2].url, '/reports/rep-1');
      assert.equal(calls[3].method, 'delete');
      assert.equal(calls[3].url, '/reports/rep-1');
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });
});
