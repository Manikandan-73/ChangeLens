import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import apiClient, {
  analyzeFileImpact,
  fetchRepositoryFile,
  inspectRepository,
  isRequestCanceled,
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
});
