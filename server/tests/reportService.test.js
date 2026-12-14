import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { AppError } from '../src/utils/AppError.js';
import {
  createSavedReport,
  deleteSavedReport,
  getSavedReportById,
  listSavedReports,
  validateAndNormalizeReportPayload,
} from '../src/services/reportService.js';

const validPayload = {
  repository: {
    owner: 'expressjs',
    repo: 'cors',
    fullName: 'expressjs/cors',
    htmlUrl: 'https://github.com/expressjs/cors',
    defaultBranch: 'master',
  },
  branch: 'master',
  targetFile: 'lib/index.js',
  impact: {
    targetFile: 'lib/index.js',
    exists: true,
    directDependencies: [],
    directDependents: ['test/example-app.js'],
    transitiveDependents: [],
    affectedFiles: [
      { filePath: 'test/example-app.js', depth: 1, via: 'lib/index.js' },
    ],
    totalAffectedCount: 1,
    maxDepth: 1,
  },
  graph: {
    nodes: ['lib/index.js', 'test/example-app.js'],
    edges: [{ from: 'test/example-app.js', to: 'lib/index.js' }],
    forward: { 'test/example-app.js': ['lib/index.js'], 'lib/index.js': [] },
    reverse: { 'lib/index.js': ['test/example-app.js'], 'test/example-app.js': [] },
    cycles: [],
    stats: { nodeCount: 2, edgeCount: 1, cycleCount: 0 },
  },
  diagnostics: {
    parseErrors: [],
    unresolvedImports: [],
    fetchFailures: [],
    skippedFiles: [],
    externalDependencies: ['vary'],
    assetDependencies: [],
  },
  completeness: {
    isComplete: true,
    totalSupportedFiles: 6,
    analyzedFileCount: 6,
  },
  warnings: [],
};

describe('reportService', () => {
  it('validates and normalizes a completed report payload', () => {
    const normalized = validateAndNormalizeReportPayload(validPayload);
    assert.equal(normalized.repository.fullName, 'expressjs/cors');
    assert.equal(normalized.branch, 'master');
    assert.equal(normalized.targetFile, 'lib/index.js');
    assert.deepEqual(normalized.summary, {
      exists: true,
      totalAffectedCount: 1,
      directDependentCount: 1,
      transitiveDependentCount: 0,
      directDependencyCount: 0,
      maxDepth: 1,
      nodeCount: 2,
      edgeCount: 1,
      cycleCount: 0,
    });
  });

  it('rejects invalid owner, targetFile traversal, or missing impact/graph data', () => {
    assert.throws(
      () =>
        validateAndNormalizeReportPayload({
          ...validPayload,
          targetFile: '../../etc/passwd',
        }),
      { statusCode: 400, code: 'INVALID_FILE_PATH' }
    );

    assert.throws(
      () =>
        validateAndNormalizeReportPayload({
          ...validPayload,
          impact: null,
        }),
      { statusCode: 400, code: 'INVALID_IMPACT_DATA' }
    );

    assert.throws(
      () =>
        validateAndNormalizeReportPayload({
          ...validPayload,
          graph: { nodes: 'bad' },
        }),
      { statusCode: 400, code: 'INVALID_GRAPH_DATA' }
    );
  });

  it('throws 503 DATABASE_UNAVAILABLE when MongoDB is disconnected', async () => {
    const disconnected = () => {
      throw new AppError('MongoDB disconnected', 503, 'DATABASE_UNAVAILABLE');
    };

    await assert.rejects(
      createSavedReport(validPayload, { ensureConnected: disconnected }),
      { statusCode: 503, code: 'DATABASE_UNAVAILABLE' }
    );
  });

  it('creates, lists, retrieves, and deletes reports using the Mongoose model interface', async () => {
    const fakeId = new mongoose.Types.ObjectId();
    const createdDoc = {
      _id: fakeId,
      ...validateAndNormalizeReportPayload(validPayload),
      createdAt: new Date('2026-12-14T10:00:00.000Z'),
      updatedAt: new Date('2026-12-14T10:00:00.000Z'),
    };

    const FakeModel = {
      create: async () => ({
        toObject: () => createdDoc,
      }),
      find: () => ({
        select: () => ({
          sort: () => ({
            limit: () => ({
              lean: async () => [createdDoc],
            }),
          }),
        }),
      }),
      findById: (id) => ({
        lean: async () => (String(id) === String(fakeId) ? createdDoc : null),
      }),
      findByIdAndDelete: (id) => ({
        lean: async () => (String(id) === String(fakeId) ? createdDoc : null),
      }),
    };

    const deps = { ensureConnected: () => {}, ReportModel: FakeModel };

    const saved = await createSavedReport(validPayload, deps);
    assert.equal(saved.id, String(fakeId));
    assert.equal(saved.targetFile, 'lib/index.js');

    const listed = await listSavedReports({ limit: 10 }, deps);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, String(fakeId));
    assert.equal(listed[0].summary.totalAffectedCount, 1);

    const fetched = await getSavedReportById(String(fakeId), deps);
    assert.equal(fetched.id, String(fakeId));
    assert.deepEqual(fetched.graph.nodes, ['lib/index.js', 'test/example-app.js']);

    await assert.rejects(getSavedReportById('not-an-object-id', deps), {
      statusCode: 400,
      code: 'INVALID_REPORT_ID',
    });

    await assert.rejects(
      getSavedReportById(String(new mongoose.Types.ObjectId()), deps),
      { statusCode: 404, code: 'REPORT_NOT_FOUND' }
    );

    const deleted = await deleteSavedReport(String(fakeId), deps);
    assert.deepEqual(deleted, { id: String(fakeId) });
  });
});
