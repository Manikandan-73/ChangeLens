import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getReportById,
  getReports,
  saveReport,
} from '../src/controllers/reportController.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

const invokeHandler = async (handler, { body = {}, params = {}, query = {} } = {}) => {
  const req = {
    method: 'POST',
    originalUrl: '/api/reports',
    body,
    params,
    query,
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
  await handler(req, res, (err) => {
    forwardedError = err;
  });

  if (forwardedError) {
    errorHandler(forwardedError, req, res, () => {});
  }

  return { statusCode, jsonBody };
};

describe('reportController error handling', () => {
  it('returns 503 DATABASE_UNAVAILABLE when MongoDB is not connected in unit test runtime', async () => {
    const saveRes = await invokeHandler(saveReport, { body: {} });
    assert.equal(saveRes.statusCode, 503);
    assert.equal(saveRes.jsonBody.code, 'DATABASE_UNAVAILABLE');

    const listRes = await invokeHandler(getReports);
    assert.equal(listRes.statusCode, 503);
    assert.equal(listRes.jsonBody.code, 'DATABASE_UNAVAILABLE');

    const getRes = await invokeHandler(getReportById, { params: { id: 'abc' } });
    assert.equal(getRes.statusCode, 503);
    assert.equal(getRes.jsonBody.code, 'DATABASE_UNAVAILABLE');
  });
});
