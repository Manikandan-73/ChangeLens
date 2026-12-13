import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../src/utils/AppError.js';
import {
  analyzeRepositoryImpact,
  clearAnalysisCache,
  runWithConcurrency,
  validateAnalysisInput,
} from '../src/services/analysis/repoAnalysisService.js';

const buildMockDeps = ({
  filesMap,
  truncated = false,
  fileListTruncated = false,
  defaultBranch = 'main',
  onFetch,
}) => {
  const treeFiles = Object.entries(filesMap).map(([filePath, spec]) => ({
    path: filePath,
    name: filePath.split('/').pop(),
    extension: `.${filePath.split('.').pop()}`,
    sha: `sha-${filePath}`,
    size: spec.size ?? (spec.content ? spec.content.length : 100),
    isTooLarge: Boolean(spec.isTooLarge),
  }));

  return {
    inspectRepo: async (owner, repo) => ({
      repository: {
        owner,
        repo,
        fullName: `${owner}/${repo}`,
        defaultBranch,
      },
      tree: {
        supportedFileCount: treeFiles.length,
        totalSupportedFileCount: fileListTruncated
          ? treeFiles.length + 50
          : treeFiles.length,
        fileListTruncated,
        totalTreeEntries: treeFiles.length + 5,
        truncated,
        isComplete: !truncated && !fileListTruncated,
        files: treeFiles,
      },
      rateLimit: { limit: 60, remaining: 50, isLowQuota: false },
    }),
    fetchMetadata: async (owner, repo) => ({
      metadata: {
        owner,
        repo,
        fullName: `${owner}/${repo}`,
        defaultBranch,
      },
      rateLimit: { limit: 60, remaining: 49, isLowQuota: false },
    }),
    fetchTree: async (owner, repo, branch) => ({
      files: treeFiles,
      totalSupportedFileCount: treeFiles.length,
      fileListTruncated: false,
      totalTreeEntries: treeFiles.length,
      truncated,
      rateLimit: { limit: 60, remaining: 48, isLowQuota: false },
    }),
    fetchFile: async ({ owner, repo, path: filePath, ref }) => {
      if (onFetch) {
        await onFetch({ owner, repo, path: filePath, ref });
      }
      const spec = filesMap[filePath];
      if (!spec) {
        throw new AppError('Not found', 404, 'FILE_NOT_FOUND');
      }
      if (spec.error) {
        throw spec.error;
      }
      return {
        file: {
          path: filePath,
          name: filePath.split('/').pop(),
          size: spec.content.length,
          content: spec.content,
        },
        rateLimit: { limit: 60, remaining: 45, isLowQuota: false },
      };
    },
  };
};

describe('repoAnalysisService', () => {
  beforeEach(() => {
    clearAnalysisCache();
  });

  it('validates owner, repo, branch, targetFile, and repoUrl inputs', () => {
    assert.deepEqual(
      validateAnalysisInput({
        repoUrl: 'https://github.com/expressjs/cors',
        targetFile: 'lib/index.js',
      }),
      {
        owner: 'expressjs',
        repo: 'cors',
        branch: null,
        targetFile: 'lib/index.js',
      }
    );

    assert.throws(
      () =>
        validateAnalysisInput({
          owner: 'expressjs',
          repo: 'cors',
          targetFile: '../secret.js',
        }),
      { statusCode: 400, code: 'INVALID_FILE_PATH' }
    );

    assert.throws(
      () =>
        validateAnalysisInput({
          owner: 'expressjs',
          repo: 'cors',
          branch: '../main',
          targetFile: 'lib/index.js',
        }),
      { statusCode: 400, code: 'INVALID_REF' }
    );

    assert.throws(
      () =>
        validateAnalysisInput({
          repoUrl: 'http://127.0.0.1:5000/a/b',
          targetFile: 'lib/index.js',
        }),
      { statusCode: 400, code: 'INVALID_REPO_URL' }
    );

    assert.throws(
      () =>
        validateAnalysisInput({
          owner: 'expressjs',
          repo: 'cors',
        }),
      { statusCode: 400, code: 'MISSING_TARGET_FILE' }
    );
  });

  it('orchestrates extraction, resolution, graph, impact, and reuses snapshot cache', async () => {
    let fetchCount = 0;
    const deps = buildMockDeps({
      filesMap: {
        'src/utils/format.ts': {
          content: 'export const format = (v: string) => v.trim();',
        },
        'src/components/Header.tsx': {
          content: `
            import React from 'react';
            import { format } from '../utils/format.js';
            import './header.css';
            export const Header = () => format('ok');
          `,
        },
        'src/App.jsx': {
          content: `
            import { Header } from './components/Header';
            import { missing } from './doesNotExist';
            export default function App() { return Header(); }
          `,
        },
      },
      onFetch: async () => {
        fetchCount += 1;
      },
    });

    const first = await analyzeRepositoryImpact(
      { owner: 'demo', repo: 'app', targetFile: 'src/utils/format.ts' },
      deps
    );

    assert.equal(first.cached, false);
    assert.equal(first.completeness.isComplete, true);
    assert.deepEqual(first.impact.directDependents, ['src/components/Header.tsx']);
    assert.deepEqual(first.impact.transitiveDependents, [
      { filePath: 'src/App.jsx', depth: 2, via: 'src/components/Header.tsx' },
    ]);
    assert.deepEqual(first.diagnostics.externalDependencies, ['react']);
    assert.deepEqual(first.diagnostics.assetDependencies, ['src/components/header.css']);
    assert.equal(first.diagnostics.unresolvedImports.length, 1);
    assert.equal(first.diagnostics.unresolvedImports[0].specifier, './doesNotExist');
    assert.equal(fetchCount, 3);

    // Second query for a different targetFile reuses cached graph without extra GitHub fetches.
    const second = await analyzeRepositoryImpact(
      { owner: 'demo', repo: 'app', targetFile: 'src/components/Header.tsx' },
      deps
    );
    assert.equal(second.cached, true);
    assert.equal(fetchCount, 3);
    assert.deepEqual(second.impact.directDependents, ['src/App.jsx']);
  });

  it('enforces bounded concurrency when fetching source files', async () => {
    let active = 0;
    let maxActive = 0;

    const filesMap = {};
    for (let i = 0; i < 12; i += 1) {
      filesMap[`src/file${i}.js`] = { content: `export const v${i} = ${i};` };
    }

    const deps = buildMockDeps({
      filesMap,
      onFetch: async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 15));
        active -= 1;
      },
    });

    const result = await analyzeRepositoryImpact(
      { owner: 'demo', repo: 'conc', targetFile: 'src/file0.js' },
      { ...deps, concurrency: 3, useCache: false }
    );

    assert.equal(result.completeness.analyzedFileCount, 12);
    assert.ok(maxActive <= 3, `Expected maxActive <= 3, got ${maxActive}`);
    assert.ok(maxActive >= 2, `Expected concurrent workers, got maxActive=${maxActive}`);
  });

  it('handles partial fetch failures, oversized files, and Babel parse errors without aborting', async () => {
    const deps = buildMockDeps({
      filesMap: {
        'src/core.js': { content: 'export const core = 1;' },
        'src/consumer.js': { content: "import { core } from './core'; export { core };" },
        'src/broken.js': { content: 'import { core } from "./core"; const bad = ;' },
        'src/failing.js': {
          error: new AppError('GitHub unreachable', 502, 'GITHUB_UNREACHABLE'),
        },
        'src/huge.js': { isTooLarge: true, size: 700 * 1024 },
      },
    });

    const result = await analyzeRepositoryImpact(
      { owner: 'demo', repo: 'partial', targetFile: 'src/core.js' },
      { ...deps, useCache: false }
    );

    assert.equal(result.completeness.isComplete, false);
    assert.equal(result.completeness.analyzedFileCount, 3);
    assert.equal(result.completeness.fetchFailureCount, 1);
    assert.equal(result.completeness.parseErrorFileCount, 1);
    assert.equal(result.completeness.skippedFileCount, 1);
    assert.deepEqual(result.impact.directDependents, ['src/consumer.js']);
    assert.equal(result.diagnostics.fetchFailures[0].filePath, 'src/failing.js');
    assert.equal(result.diagnostics.parseErrors[0].filePath, 'src/broken.js');
    assert.equal(result.diagnostics.skippedFiles[0].reason, 'FILE_TOO_LARGE');
    assert.ok(result.warnings.length >= 3);
  });

  it('stops remaining fetches on RATE_LIMITED and marks result partial without caching it', async () => {
    let fetchCalls = 0;
    const filesMap = {
      'src/a.js': { content: 'export const a = 1;' },
      'src/b.js': {
        error: new AppError('Rate limit exceeded', 429, 'RATE_LIMITED'),
      },
      'src/c.js': { content: 'export const c = 3;' },
      'src/d.js': { content: 'export const d = 4;' },
    };

    const deps = buildMockDeps({
      filesMap,
      onFetch: async () => {
        fetchCalls += 1;
      },
    });

    const result = await analyzeRepositoryImpact(
      { owner: 'demo', repo: 'ratelimit', targetFile: 'src/a.js' },
      { ...deps, concurrency: 1 }
    );

    assert.equal(result.completeness.rateLimitHit, true);
    assert.equal(result.completeness.isComplete, false);
    assert.equal(fetchCalls, 2); // a.js succeeded, b.js threw 429, c.js & d.js skipped
    assert.ok(
      result.diagnostics.skippedFiles.some((item) => item.reason === 'RATE_LIMITED')
    );

    // Must not return cached partial rate-limited result on retry
    const retry = await analyzeRepositoryImpact(
      { owner: 'demo', repo: 'ratelimit', targetFile: 'src/a.js' },
      { ...deps, concurrency: 1 }
    );
    assert.equal(retry.cached, false);
  });

  it('surfaces warnings for truncated GitHub trees and analysis batch caps while prioritizing targetFile', async () => {
    const filesMap = {
      'src/a.js': { content: 'export const a = 1;' },
      'src/b.js': { content: 'export const b = 2;' },
      'src/zTarget.js': { content: "import { a } from './a'; export const z = a;" },
    };

    const deps = buildMockDeps({
      filesMap,
      truncated: true,
      fileListTruncated: true,
    });

    const result = await analyzeRepositoryImpact(
      { owner: 'demo', repo: 'huge', targetFile: 'src/zTarget.js' },
      { ...deps, maxAnalyzedFiles: 2, useCache: false }
    );

    assert.equal(result.completeness.isComplete, false);
    assert.equal(result.completeness.treeTruncated, true);
    assert.equal(result.completeness.fileListTruncated, true);
    assert.equal(result.completeness.analysisBatchCapped, true);
    assert.equal(result.impact.exists, true);
    assert.deepEqual(result.impact.directDependencies, ['src/a.js']);
    assert.ok(result.warnings.length >= 3);
  });

  it('isolates concurrent analysis requests for different repositories', async () => {
    const depsA = buildMockDeps({
      filesMap: {
        'src/aCore.js': { content: 'export const a = 1;' },
        'src/aPage.js': { content: "import { a } from './aCore';" },
      },
      onFetch: async () => {
        await new Promise((resolve) => setTimeout(resolve, 25));
      },
    });

    const depsB = buildMockDeps({
      filesMap: {
        'src/bCore.js': { content: 'export const b = 2;' },
        'src/bPage.js': { content: "import { b } from './bCore';" },
      },
    });

    const [resA, resB] = await Promise.all([
      analyzeRepositoryImpact(
        { owner: 'orgA', repo: 'repoA', targetFile: 'src/aCore.js' },
        { ...depsA, useCache: false }
      ),
      analyzeRepositoryImpact(
        { owner: 'orgB', repo: 'repoB', targetFile: 'src/bCore.js' },
        { ...depsB, useCache: false }
      ),
    ]);

    assert.equal(resA.repository.repo, 'repoA');
    assert.deepEqual(resA.impact.directDependents, ['src/aPage.js']);
    assert.equal(resB.repository.repo, 'repoB');
    assert.deepEqual(resB.impact.directDependents, ['src/bPage.js']);
  });

  it('runWithConcurrency preserves input order across workers', async () => {
    const output = await runWithConcurrency([10, 20, 30, 40], 2, async (n) => n * 2);
    assert.deepEqual(output, [20, 40, 60, 80]);
  });
});
