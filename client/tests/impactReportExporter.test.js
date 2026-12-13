import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildImpactReport,
  buildImpactReportFileName,
  canExportImpactReport,
  downloadImpactReport,
  serializeImpactReport,
} from '../src/utils/impactReportExporter.js';

const repository = {
  owner: 'facebook',
  repo: 'react',
  fullName: 'facebook/react',
  defaultBranch: 'main',
};

const analysisData = {
  status: 'ok',
  repository,
  branch: 'main',
  targetFile: 'packages/react/src/ReactSharedSubset.js',
  impact: {
    targetFile: 'packages/react/src/ReactSharedSubset.js',
    exists: true,
    directDependencies: ['packages/shared/utils.js'],
    directDependents: ['packages/react/src/React.js'],
    transitiveDependents: [
      {
        filePath: 'packages/react-dom/src/client/ReactDOM.js',
        depth: 2,
        via: 'packages/react/src/React.js',
      },
    ],
    affectedFiles: [
      { filePath: 'packages/react/src/React.js', depth: 1, via: 'packages/react/src/ReactSharedSubset.js' },
      { filePath: 'packages/react-dom/src/client/ReactDOM.js', depth: 2, via: 'packages/react/src/React.js' },
    ],
    totalAffectedCount: 2,
    maxDepth: 2,
  },
  graph: {
    nodes: ['packages/react/src/React.js'],
    edges: [],
    forward: {},
    reverse: {},
    cycles: [],
    stats: { nodeCount: 1, edgeCount: 0, cycleCount: 0 },
  },
  diagnostics: {
    parseErrors: [],
    unresolvedImports: [],
    fetchFailures: [],
    skippedFiles: [],
    externalDependencies: ['react'],
    assetDependencies: [],
  },
  completeness: {
    isComplete: true,
    totalSupportedFiles: 120,
    analyzedFileCount: 118,
  },
  warnings: ['Example warning'],
  rateLimit: { limit: 5000, remaining: 4990, resetAt: '2026-01-01T00:00:00.000Z' },
  cached: false,
};

describe('canExportImpactReport', () => {
  it('is false when no analysis is available', () => {
    assert.equal(canExportImpactReport(null), false);
    assert.equal(canExportImpactReport(undefined), false);
    assert.equal(canExportImpactReport({}), false);
    assert.equal(canExportImpactReport({ impact: null }), false);
  });

  it('is true when a completed impact result exists', () => {
    assert.equal(canExportImpactReport(analysisData), true);
  });
});

describe('buildImpactReport', () => {
  it('returns null when there is no analysis to export', () => {
    assert.equal(buildImpactReport({ analysisData: null, repository }), null);
    assert.equal(buildImpactReport({}), null);
  });

  it('builds the report from the actual analysis response', () => {
    const report = buildImpactReport({
      analysisData,
      repository,
      exportedAt: new Date('2026-01-01T12:00:00.000Z'),
    });

    assert.equal(report.report.format, 'changelens-impact-report');
    assert.equal(report.report.version, 1);
    assert.equal(report.report.exportedAt, '2026-01-01T12:00:00.000Z');
    assert.deepEqual(report.repository, repository);
    assert.equal(report.branch, 'main');
    assert.equal(report.targetFile, 'packages/react/src/ReactSharedSubset.js');

    assert.deepEqual(report.summary, {
      exists: true,
      totalAffectedCount: 2,
      directDependentCount: 1,
      transitiveDependentCount: 1,
      directDependencyCount: 1,
      maxDepth: 2,
    });

    assert.deepEqual(report.impact, analysisData.impact);
    assert.deepEqual(report.graph, analysisData.graph);
    assert.deepEqual(report.diagnostics, analysisData.diagnostics);
    assert.deepEqual(report.completeness, analysisData.completeness);
    assert.deepEqual(report.warnings, ['Example warning']);
  });

  it('falls back to the analysis response repository when none is passed', () => {
    const report = buildImpactReport({ analysisData });
    assert.deepEqual(report.repository, repository);
  });
});

describe('buildImpactReportFileName', () => {
  it('builds a filesystem-safe JSON file name', () => {
    assert.equal(
      buildImpactReportFileName(repository, 'packages/react/src/ReactSharedSubset.js'),
      'changelens-facebook-react-packages-react-src-ReactSharedSubset.js.json'
    );
  });

  it('falls back gracefully when details are missing', () => {
    assert.equal(
      buildImpactReportFileName(null, null),
      'changelens-repository-target-file.json'
    );
  });
});

describe('serializeImpactReport', () => {
  it('produces pretty-printed JSON that round-trips', () => {
    const report = buildImpactReport({ analysisData, repository });
    const json = serializeImpactReport(report);

    assert.ok(json.includes('\n  "report"'));
    assert.deepEqual(JSON.parse(json), report);
  });
});

describe('downloadImpactReport', () => {
  it('returns null and creates no download when there is no analysis', () => {
    let objectUrlCreated = false;
    const urlRef = {
      createObjectURL: () => {
        objectUrlCreated = true;
        return 'blob:fake';
      },
      revokeObjectURL: () => {},
    };
    const documentRef = { createElement: () => ({ click() {} }), body: { appendChild() {} } };

    const result = downloadImpactReport({ analysisData: null, documentRef, urlRef });

    assert.equal(result, null);
    assert.equal(objectUrlCreated, false);
  });

  it('downloads a JSON blob and revokes the object URL afterwards', () => {
    const created = { blobs: [], urls: [], revoked: [] };
    const link = { href: '', download: '', clicked: false, click() { this.clicked = true; }, remove() {} };
    const urlRef = {
      createObjectURL: (blob) => {
        created.blobs.push(blob);
        const url = `blob:fake-${created.urls.length}`;
        created.urls.push(url);
        return url;
      },
      revokeObjectURL: (url) => created.revoked.push(url),
    };
    const documentRef = {
      createElement: () => link,
      body: { appendChild() {} },
    };

    const fileName = downloadImpactReport({
      analysisData,
      repository,
      documentRef,
      urlRef,
    });

    assert.equal(fileName, 'changelens-facebook-react-packages-react-src-ReactSharedSubset.js.json');
    assert.equal(link.download, fileName);
    assert.equal(link.clicked, true);
    assert.equal(created.blobs.length, 1);
    assert.equal(created.blobs[0].type, 'application/json;charset=utf-8');
    assert.deepEqual(created.revoked, created.urls);
  });
});
