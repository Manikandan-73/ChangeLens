import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeImpact } from '../src/controllers/analysisController.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

const invokeControllerWithErrorHandler = async (body) => {
  const req = {
    method: 'POST',
    originalUrl: '/api/analysis',
    body,
  };

  let statusCode = null;
  let jsonBody = null;
  const res = {
    headersSent: false,
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      jsonBody = payload;
      return this;
    },
  };

  let forwardedError = null;
  await analyzeImpact(req, res, (err) => {
    forwardedError = err;
  });

  if (forwardedError) {
    errorHandler(forwardedError, req, res, () => {});
  }

  return { statusCode, jsonBody };
};

describe('analysisController validation and error handling', () => {
  it('rejects missing targetFile with 400 MISSING_TARGET_FILE', async () => {
    const { statusCode, jsonBody } = await invokeControllerWithErrorHandler({
      owner: 'expressjs',
      repo: 'cors',
    });

    assert.equal(statusCode, 400);
    assert.equal(jsonBody.status, 'error');
    assert.equal(jsonBody.code, 'MISSING_TARGET_FILE');
  });

  it('rejects invalid owner, repo, branch, and path traversal inputs', async () => {
    const invalidOwner = await invokeControllerWithErrorHandler({
      owner: '-bad-owner',
      repo: 'cors',
      targetFile: 'lib/index.js',
    });
    assert.equal(invalidOwner.statusCode, 400);
    assert.equal(invalidOwner.jsonBody.code, 'INVALID_OWNER');

    const invalidBranch = await invokeControllerWithErrorHandler({
      owner: 'expressjs',
      repo: 'cors',
      branch: 'main/../secret',
      targetFile: 'lib/index.js',
    });
    assert.equal(invalidBranch.statusCode, 400);
    assert.equal(invalidBranch.jsonBody.code, 'INVALID_REF');

    const invalidTarget = await invokeControllerWithErrorHandler({
      owner: 'expressjs',
      repo: 'cors',
      targetFile: '../../etc/passwd',
    });
    assert.equal(invalidTarget.statusCode, 400);
    assert.equal(invalidTarget.jsonBody.code, 'INVALID_FILE_PATH');

    const ssrfUrl = await invokeControllerWithErrorHandler({
      repoUrl: 'http://127.0.0.1:27017/a/b',
      targetFile: 'lib/index.js',
    });
    assert.equal(ssrfUrl.statusCode, 400);
    assert.equal(ssrfUrl.jsonBody.code, 'INVALID_REPO_URL');
  });
});
