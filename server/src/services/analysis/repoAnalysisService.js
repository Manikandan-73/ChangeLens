import { AppError } from '../../utils/AppError.js';
import {
  parseGitHubRepoUrl,
  validateGitRef,
  validateOwner,
  validateRepoFilePath,
  validateRepoName,
} from '../../utils/githubUrlValidator.js';
import { createTtlCache } from '../../utils/ttlCache.js';
import {
  fetchFileContent,
  fetchFilteredRepoTree,
  fetchRepoMetadata,
  inspectPublicRepository,
} from '../githubService.js';
import { extractFileDependencies } from './astDependencyExtractor.js';
import {
  analyzeFileImpact,
  buildDependencyGraph,
  serializeDependencyGraph,
} from './dependencyGraph.js';
import { resolveFileDependencies } from './modulePathResolver.js';

export const DEFAULT_ANALYSIS_CONCURRENCY = 5;
export const DEFAULT_MAX_ANALYZED_FILES = 150;

// Short-TTL snapshot cache keyed by owner/repo@branch so repeated impact queries
// on different target files reuse the already-built dependency graph without extra GitHub calls.
const analysisSnapshotCache = createTtlCache({
  ttlMs: 3 * 60 * 1000,
  maxEntries: 15,
});
const inFlightSnapshots = new Map();

export const clearAnalysisCache = () => {
  analysisSnapshotCache.clear();
  inFlightSnapshots.clear();
};

/**
 * Runs an async worker across `items` with bounded concurrency so we never fire
 * hundreds of simultaneous GitHub API requests.
 */
export const runWithConcurrency = async (items, concurrency, worker) => {
  const limit = Math.max(1, Math.min(concurrency || 1, items.length || 1));
  const results = new Array(items.length);
  let nextIndex = 0;

  const runner = async () => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await worker(items[currentIndex], currentIndex);
    }
  };

  await Promise.all(Array.from({ length: limit }, () => runner()));
  return results;
};

/**
 * Normalizes and validates analysis request inputs using existing Phase 2 validators.
 */
export const validateAnalysisInput = (input = {}) => {
  let owner;
  let repo;

  if (input.repoUrl !== undefined && input.repoUrl !== null && input.repoUrl !== '') {
    const parsed = parseGitHubRepoUrl(input.repoUrl);
    owner = parsed.owner;
    repo = parsed.repo;
  } else {
    owner = validateOwner(input.owner);
    repo = validateRepoName(input.repo);
  }

  const branch =
    input.branch !== undefined && input.branch !== null && String(input.branch).trim() !== ''
      ? validateGitRef(String(input.branch).trim())
      : null;

  if (input.targetFile === undefined || input.targetFile === null || String(input.targetFile).trim() === '') {
    throw new AppError(
      'targetFile is required for impact analysis.',
      400,
      'MISSING_TARGET_FILE'
    );
  }

  const targetFile = validateRepoFilePath(String(input.targetFile));

  return {
    owner,
    repo,
    branch,
    targetFile,
  };
};

/**
 * Selects which tree files to fetch and analyze while respecting MAX_ANALYZED_FILES
 * and ensuring `targetFile` is always prioritized if present in the tree.
 */
const selectFilesForAnalysis = (treeFiles, targetFile, maxAnalyzedFiles) => {
  const fetchable = [];
  const skippedFiles = [];

  for (const file of treeFiles) {
    if (file.isTooLarge) {
      skippedFiles.push({
        filePath: file.path,
        reason: 'FILE_TOO_LARGE',
      });
    } else {
      fetchable.push(file);
    }
  }

  const cap = maxAnalyzedFiles > 0 ? maxAnalyzedFiles : fetchable.length;
  let filesToFetch = fetchable;
  let analysisBatchCapped = false;

  if (fetchable.length > cap) {
    analysisBatchCapped = true;
    const sliced = fetchable.slice(0, cap);
    const targetEntry = fetchable.find((file) => file.path === targetFile);

    if (targetEntry && !sliced.some((file) => file.path === targetFile)) {
      filesToFetch = [...sliced.slice(0, Math.max(0, cap - 1)), targetEntry];
    } else {
      filesToFetch = sliced;
    }

    const selectedSet = new Set(filesToFetch.map((file) => file.path));
    for (const file of fetchable) {
      if (!selectedSet.has(file.path)) {
        skippedFiles.push({
          filePath: file.path,
          reason: 'ANALYSIS_FILE_CAP',
        });
      }
    }
  }

  return {
    filesToFetch,
    skippedFiles,
    analysisBatchCapped,
  };
};

/**
 * Loads repository metadata and tree while reusing inspectPublicRepository caching
 * when analyzing the default branch.
 */
const loadRepositoryAndTree = async (
  { owner, repo, branch },
  { inspectRepo, fetchMetadata, fetchTree }
) => {
  const inspected = await inspectRepo(owner, repo);

  if (!branch || branch === inspected.repository.defaultBranch) {
    return {
      repository: inspected.repository,
      branch: inspected.repository.defaultBranch,
      tree: inspected.tree,
      rateLimit: inspected.rateLimit || null,
    };
  }

  // Non-default branch requested: fetch tree specifically for that branch.
  const metaResult = await fetchMetadata(owner, repo);
  const treeResult = await fetchTree(
    metaResult.metadata.owner,
    metaResult.metadata.repo,
    branch
  );

  return {
    repository: metaResult.metadata,
    branch,
    tree: {
      supportedFileCount: treeResult.files.length,
      totalSupportedFileCount: treeResult.totalSupportedFileCount,
      fileListTruncated: treeResult.fileListTruncated,
      totalTreeEntries: treeResult.totalTreeEntries,
      truncated: treeResult.truncated,
      isComplete: !treeResult.truncated && !treeResult.fileListTruncated,
      files: treeResult.files,
    },
    rateLimit: treeResult.rateLimit || metaResult.rateLimit || null,
  };
};

/**
 * Builds (or retrieves from short-TTL snapshot cache) the parsed dependency graph
 * and diagnostics for a repository branch. Isolated per invocation via local state.
 */
const buildOrLoadSnapshot = async (
  { owner, repo, branch, targetFile, maxAnalyzedFiles, concurrency, useCache },
  deps
) => {
  const repoContext = await loadRepositoryAndTree({ owner, repo, branch }, deps);
  const resolvedOwner = repoContext.repository.owner;
  const resolvedRepo = repoContext.repository.repo;
  const resolvedBranch = repoContext.branch;
  const targetIncluded = repoContext.tree.files.some((f) => f.path === targetFile);

  const snapshotKey = `${resolvedOwner.toLowerCase()}/${resolvedRepo.toLowerCase()}@${resolvedBranch}:${maxAnalyzedFiles}:${targetIncluded ? 'has' : 'no'}`;

  if (useCache) {
    const cachedSnapshot = analysisSnapshotCache.get(snapshotKey);
    if (
      cachedSnapshot &&
      (!targetIncluded || cachedSnapshot.analyzedPathSet.has(targetFile))
    ) {
      return {
        snapshot: cachedSnapshot,
        cached: true,
      };
    }

    if (inFlightSnapshots.has(snapshotKey)) {
      const sharedSnapshot = await inFlightSnapshots.get(snapshotKey);
      if (!targetIncluded || sharedSnapshot.analyzedPathSet.has(targetFile)) {
        return {
          snapshot: sharedSnapshot,
          cached: true,
        };
      }
    }
  }

  const buildPromise = (async () => {
    const treeFiles = repoContext.tree.files || [];
    const { filesToFetch, skippedFiles, analysisBatchCapped } =
      selectFilesForAnalysis(treeFiles, targetFile, maxAnalyzedFiles);

    let latestRateLimit = repoContext.rateLimit;
    let rateLimitHit = false;
    const fetchFailures = [];
    const parseErrors = [];
    const unresolvedImports = [];
    const externalSet = new Set();
    const assetSet = new Set();
    const resolvedEntries = [];
    const analyzedPathSet = new Set();

    await runWithConcurrency(filesToFetch, concurrency, async (fileEntry) => {
      if (rateLimitHit) {
        skippedFiles.push({
          filePath: fileEntry.path,
          reason: 'RATE_LIMITED',
        });
        return;
      }

      try {
        const result = await deps.fetchFile({
          owner: resolvedOwner,
          repo: resolvedRepo,
          path: fileEntry.path,
          ref: resolvedBranch,
        });

        if (result.rateLimit) {
          latestRateLimit = result.rateLimit;
        }

        const extracted = extractFileDependencies(
          result.file.content,
          fileEntry.path
        );
        analyzedPathSet.add(fileEntry.path);

        if (!extracted.parseSuccess && extracted.parseErrors.length > 0) {
          parseErrors.push({
            filePath: fileEntry.path,
            errors: extracted.parseErrors,
          });
        }

        const resolved = resolveFileDependencies(extracted, treeFiles);
        resolvedEntries.push(resolved);

        for (const extPkg of resolved.externalDependencies) {
          externalSet.add(extPkg);
        }
        for (const assetPath of resolved.assetDependencies) {
          assetSet.add(assetPath);
        }
        for (const unresolved of resolved.unresolvedImports) {
          unresolvedImports.push({
            filePath: fileEntry.path,
            specifier: unresolved.specifier,
            reason: unresolved.reason,
            line: unresolved.line ?? null,
          });
        }
      } catch (error) {
        if (error?.code === 'RATE_LIMITED' || error?.statusCode === 429) {
          rateLimitHit = true;
          skippedFiles.push({
            filePath: fileEntry.path,
            reason: 'RATE_LIMITED',
          });
          return;
        }

        fetchFailures.push({
          filePath: fileEntry.path,
          message: error?.message || 'Failed to fetch source file.',
          code: error?.code || 'FETCH_FAILED',
        });
      }
    });

    const byFilePath = (a, b) => a.filePath.localeCompare(b.filePath);
    parseErrors.sort(byFilePath);
    unresolvedImports.sort(
      (a, b) => a.filePath.localeCompare(b.filePath) || (a.line ?? 0) - (b.line ?? 0)
    );
    fetchFailures.sort(byFilePath);
    skippedFiles.sort(byFilePath);

    const graph = buildDependencyGraph(resolvedEntries, treeFiles);
    const serializedGraph = serializeDependencyGraph(graph);

    const warnings = [];
    if (repoContext.tree.truncated) {
      warnings.push(
        `GitHub truncated the recursive repository tree after ${repoContext.tree.totalTreeEntries} entries, so some files may be missing from analysis.`
      );
    }
    if (repoContext.tree.fileListTruncated) {
      warnings.push(
        `Repository contains ${repoContext.tree.totalSupportedFileCount} supported JS/TS files, exceeding the ${treeFiles.length}-file tree cap.`
      );
    }
    if (analysisBatchCapped) {
      warnings.push(
        `Analyzed ${filesToFetch.length} of ${treeFiles.length} supported files due to the ${maxAnalyzedFiles}-file analysis cap.`
      );
    }
    const oversizedCount = skippedFiles.filter(
      (item) => item.reason === 'FILE_TOO_LARGE'
    ).length;
    if (oversizedCount > 0) {
      warnings.push(
        `Skipped ${oversizedCount} file(s) exceeding the 500 KB size limit.`
      );
    }
    if (rateLimitHit) {
      warnings.push(
        'GitHub API rate limit was reached during source fetching. Results are partial.'
      );
    }
    if (fetchFailures.length > 0) {
      warnings.push(
        `Failed to fetch ${fetchFailures.length} file(s); dependency edges from those files are omitted.`
      );
    }
    if (parseErrors.length > 0) {
      warnings.push(
        `${parseErrors.length} file(s) had Babel syntax/parse errors; dependencies from broken sections may be incomplete.`
      );
    }

    const isComplete =
      !repoContext.tree.truncated &&
      !repoContext.tree.fileListTruncated &&
      !analysisBatchCapped &&
      !rateLimitHit &&
      oversizedCount === 0 &&
      fetchFailures.length === 0;

    const snapshot = {
      repository: repoContext.repository,
      branch: resolvedBranch,
      graph,
      serializedGraph,
      analyzedPathSet,
      diagnostics: {
        parseErrors,
        unresolvedImports,
        fetchFailures,
        skippedFiles,
        externalDependencies: [...externalSet].sort((a, b) => a.localeCompare(b)),
        assetDependencies: [...assetSet].sort((a, b) => a.localeCompare(b)),
      },
      completeness: {
        isComplete,
        treeTruncated: Boolean(repoContext.tree.truncated),
        fileListTruncated: Boolean(repoContext.tree.fileListTruncated),
        analysisBatchCapped,
        rateLimitHit,
        totalSupportedFiles:
          repoContext.tree.totalSupportedFileCount ?? treeFiles.length,
        analyzedFileCount: analyzedPathSet.size,
        skippedFileCount: skippedFiles.length,
        fetchFailureCount: fetchFailures.length,
        parseErrorFileCount: parseErrors.length,
      },
      warnings,
      rateLimit: latestRateLimit,
    };

    if (useCache && !rateLimitHit) {
      analysisSnapshotCache.set(snapshotKey, snapshot);
    }

    return snapshot;
  })();

  if (useCache) {
    inFlightSnapshots.set(snapshotKey, buildPromise);
  }

  try {
    const snapshot = await buildPromise;
    return {
      snapshot,
      cached: false,
    };
  } finally {
    inFlightSnapshots.delete(snapshotKey);
  }
};

/**
 * Coordinates repository inspection, bounded-concurrency source fetching,
 * AST extraction, path resolution, graph construction, and reverse impact analysis.
 */
export const analyzeRepositoryImpact = async (input, options = {}) => {
  const { owner, repo, branch, targetFile } = validateAnalysisInput(input);

  const maxAnalyzedFiles =
    options.maxAnalyzedFiles ?? DEFAULT_MAX_ANALYZED_FILES;
  const concurrency = options.concurrency ?? DEFAULT_ANALYSIS_CONCURRENCY;
  const useCache = options.useCache ?? true;

  const deps = {
    inspectRepo: options.inspectRepo || inspectPublicRepository,
    fetchMetadata: options.fetchMetadata || fetchRepoMetadata,
    fetchTree: options.fetchTree || fetchFilteredRepoTree,
    fetchFile: options.fetchFile || fetchFileContent,
  };

  const { snapshot, cached } = await buildOrLoadSnapshot(
    {
      owner,
      repo,
      branch,
      targetFile,
      maxAnalyzedFiles,
      concurrency,
      useCache,
    },
    deps
  );

  const impact = analyzeFileImpact(snapshot.graph, targetFile);
  const warnings = [...snapshot.warnings];

  if (!impact.exists) {
    warnings.push(
      `Target file "${targetFile}" was not found in the supported JS/TS file tree.`
    );
  }

  return {
    repository: snapshot.repository,
    branch: snapshot.branch,
    targetFile,
    impact,
    graph: snapshot.serializedGraph,
    diagnostics: snapshot.diagnostics,
    completeness: snapshot.completeness,
    warnings,
    rateLimit: snapshot.rateLimit,
    cached,
  };
};
