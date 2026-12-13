import axios from 'axios';
import path from 'node:path';
import { AppError } from '../utils/AppError.js';
import { createTtlCache } from '../utils/ttlCache.js';
import {
  validateGitRef,
  validateOwner,
  validateRepoFilePath,
  validateRepoName,
} from '../utils/githubUrlValidator.js';

export const SUPPORTED_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx']);
export const IGNORED_DIRECTORIES = new Set([
  'node_modules',
  'dist',
  'build',
  '.next',
  '.nuxt',
  'coverage',
  '.git',
  'out',
  'vendor',
]);
export const MAX_FILE_SIZE_BYTES = 500 * 1024; // 500 KB
export const MAX_RETURNED_FILES = 2000;
const LOW_QUOTA_THRESHOLD = 10;

// Bounded short-TTL caches reduce redundant GitHub calls and preserve API quota.
const publicRepoCache = createTtlCache({
  ttlMs: 5 * 60 * 1000,
  maxEntries: 200,
});
const repoInspectCache = createTtlCache({
  ttlMs: 3 * 60 * 1000,
  maxEntries: 25,
});
const fileContentCache = createTtlCache({
  ttlMs: 3 * 60 * 1000,
  maxEntries: 100,
});

let lastKnownRateLimit = null;

export const clearGitHubCaches = () => {
  publicRepoCache.clear();
  repoInspectCache.clear();
  fileContentCache.clear();
  lastKnownRateLimit = null;
};

const githubClient = axios.create({
  baseURL: 'https://api.github.com',
  timeout: 12000,
  headers: {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ChangeLens-Analyzer',
    'X-GitHub-Api-Version': '2022-11-28',
  },
});

/**
 * Builds per-request headers, attaching an optional server-side GITHUB_TOKEN
 * without ever exposing credentials to the frontend.
 */
const buildAuthHeaders = () => {
  const token = process.env.GITHUB_TOKEN?.trim();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/**
 * Extracts GitHub rate-limit metadata from response headers.
 */
const extractRateLimit = (headers = {}) => {
  const limit = Number(headers['x-ratelimit-limit']);
  const remaining = Number(headers['x-ratelimit-remaining']);
  const resetEpoch = Number(headers['x-ratelimit-reset']);

  if (Number.isNaN(limit) || Number.isNaN(remaining)) {
    return null;
  }

  const info = {
    limit,
    remaining,
    isLowQuota: remaining <= LOW_QUOTA_THRESHOLD,
    resetAt: Number.isNaN(resetEpoch)
      ? null
      : new Date(resetEpoch * 1000).toISOString(),
  };

  lastKnownRateLimit = info;
  return info;
};

/**
 * Converts GitHub REST API errors into consistent operational AppErrors.
 */
const mapGitHubError = (error, context) => {
  if (error instanceof AppError) {
    return error;
  }

  if (!error.response) {
    const message =
      error.code === 'ECONNABORTED'
        ? 'GitHub API request timed out. Please try again.'
        : 'Unable to reach GitHub API. Please check your network connection and try again.';
    return new AppError(message, 502, 'GITHUB_UNREACHABLE');
  }

  const { status, headers, data } = error.response;
  const apiMessage = data?.message || '';

  if (status === 401) {
    return new AppError(
      'GitHub API authentication failed. Verify GITHUB_TOKEN on the server.',
      502,
      'GITHUB_AUTH_FAILED'
    );
  }

  if (
    status === 429 ||
    (status === 403 &&
      (headers?.['x-ratelimit-remaining'] === '0' ||
        apiMessage.toLowerCase().includes('rate limit')))
  ) {
    const resetEpoch = Number(headers?.['x-ratelimit-reset']);
    const resetHint = Number.isNaN(resetEpoch)
      ? 'shortly'
      : `at ${new Date(resetEpoch * 1000).toLocaleTimeString()}`;

    return new AppError(
      `GitHub API rate limit exceeded. Try again ${resetHint} or configure an optional GITHUB_TOKEN on the server.`,
      429,
      'RATE_LIMITED'
    );
  }

  if (status === 403) {
    return new AppError(
      'Access to this GitHub resource was denied.',
      403,
      'GITHUB_FORBIDDEN'
    );
  }

  if (status === 404) {
    if (context === 'repo') {
      return new AppError(
        'Repository not found or it is private. Only public GitHub repositories are supported.',
        404,
        'REPO_NOT_FOUND'
      );
    }
    if (context === 'tree') {
      return new AppError(
        'Repository branch or file tree could not be found.',
        404,
        'TREE_NOT_FOUND'
      );
    }
    return new AppError(
      'Requested file was not found in this repository branch.',
      404,
      'FILE_NOT_FOUND'
    );
  }

  if (status === 409) {
    return new AppError(
      'This repository is empty and has no committed files to inspect.',
      409,
      'EMPTY_REPOSITORY'
    );
  }

  return new AppError(
    `GitHub API returned an unexpected error (${status}).`,
    502,
    'GITHUB_API_ERROR'
  );
};

/**
 * Checks whether any parent folder in a repo-relative path belongs to IGNORED_DIRECTORIES.
 */
export const isIgnoredRepoPath = (repoPath) => {
  const segments = repoPath.split('/');
  const dirSegments = segments.slice(0, -1);
  return dirSegments.some((segment) => IGNORED_DIRECTORIES.has(segment));
};

/**
 * Checks whether a path is a supported JS/TS source file (excluding .d.ts declarations).
 */
export const isSupportedSourceFile = (repoPath) => {
  const lower = repoPath.toLowerCase();
  if (lower.endsWith('.d.ts')) {
    return false;
  }
  const ext = path.posix.extname(lower);
  return SUPPORTED_EXTENSIONS.has(ext);
};

/**
 * Filters raw GitHub tree entries to supported JS/TS source blobs in a normalized format
 * suitable for both the Phase 2 file explorer and the Phase 3 Babel dependency engine.
 */
export const filterSupportedTreeEntries = (treeEntries = []) => {
  return treeEntries
    .filter(
      (entry) =>
        entry &&
        entry.type === 'blob' &&
        typeof entry.path === 'string' &&
        !isIgnoredRepoPath(entry.path) &&
        isSupportedSourceFile(entry.path)
    )
    .map((entry) => {
      const name = path.posix.basename(entry.path);
      const extension = path.posix.extname(name).toLowerCase();
      const size = typeof entry.size === 'number' ? entry.size : 0;

      return {
        path: entry.path,
        name,
        extension,
        sha: entry.sha,
        size,
        isTooLarge: size > MAX_FILE_SIZE_BYTES,
      };
    })
    .sort((a, b) => a.path.localeCompare(b.path));
};

/**
 * Caps a sorted file list for responsive explorer rendering while reporting
 * whether additional supported files were omitted.
 */
export const capSupportedFiles = (files, maxFiles = MAX_RETURNED_FILES) => {
  const totalSupportedFileCount = files.length;
  const fileListTruncated = maxFiles > 0 && totalSupportedFileCount > maxFiles;
  const cappedFiles = fileListTruncated ? files.slice(0, maxFiles) : files;

  return {
    files: cappedFiles,
    totalSupportedFileCount,
    fileListTruncated,
  };
};

/**
 * Ensures repository metadata confirms public visibility.
 * Returns 404 (same as missing repos) so private repositories cannot be enumerated.
 */
export const assertPublicRepoMetadata = (data) => {
  if (!data || data.private) {
    throw new AppError(
      'Repository not found or it is private. Only public GitHub repositories are supported.',
      404,
      'REPO_NOT_FOUND'
    );
  }
};

const getVisibilityCacheKey = (owner, repo) =>
  `${owner.toLowerCase()}/${repo.toLowerCase()}`;

const markRepoPublicInCache = (owner, repo) => {
  publicRepoCache.set(getVisibilityCacheKey(owner, repo), true);
};

const isRepoCachedPublic = (owner, repo) =>
  Boolean(publicRepoCache.get(getVisibilityCacheKey(owner, repo)));

/**
 * Fetches public repository metadata from GitHub REST API.
 */
export const fetchRepoMetadata = async (owner, repo) => {
  const safeOwner = validateOwner(owner);
  const safeRepo = validateRepoName(repo);

  try {
    const response = await githubClient.get(
      `/repos/${encodeURIComponent(safeOwner)}/${encodeURIComponent(safeRepo)}`,
      { headers: buildAuthHeaders() }
    );

    const data = response.data;
    assertPublicRepoMetadata(data);

    const resolvedOwner = data.owner?.login || safeOwner;
    const resolvedRepo = data.name || safeRepo;
    markRepoPublicInCache(safeOwner, safeRepo);
    markRepoPublicInCache(resolvedOwner, resolvedRepo);

    return {
      metadata: {
        owner: resolvedOwner,
        repo: resolvedRepo,
        fullName: data.full_name,
        description: data.description || '',
        defaultBranch: data.default_branch,
        language: data.language || 'Unknown',
        stars: data.stargazers_count ?? 0,
        sizeKb: data.size ?? 0,
        htmlUrl: data.html_url,
        updatedAt: data.updated_at,
      },
      rateLimit: extractRateLimit(response.headers),
    };
  } catch (error) {
    publicRepoCache.delete(getVisibilityCacheKey(safeOwner, safeRepo));
    throw mapGitHubError(error, 'repo');
  }
};

/**
 * Verifies that the target repository is public before accessing trees or file contents,
 * protecting against direct calls to /api/repos/file when GITHUB_TOKEN is configured.
 */
export const ensurePublicRepository = async (owner, repo) => {
  const safeOwner = validateOwner(owner);
  const safeRepo = validateRepoName(repo);

  if (isRepoCachedPublic(safeOwner, safeRepo)) {
    return;
  }

  await fetchRepoMetadata(safeOwner, safeRepo);
};

/**
 * Fetches the recursive Git tree for a branch and filters supported JS/TS files.
 */
export const fetchFilteredRepoTree = async (
  owner,
  repo,
  branch,
  { maxFiles = MAX_RETURNED_FILES } = {}
) => {
  const safeOwner = validateOwner(owner);
  const safeRepo = validateRepoName(repo);
  const safeBranch = validateGitRef(branch);

  await ensurePublicRepository(safeOwner, safeRepo);

  try {
    const response = await githubClient.get(
      `/repos/${encodeURIComponent(safeOwner)}/${encodeURIComponent(safeRepo)}/git/trees/${encodeURIComponent(safeBranch)}`,
      {
        params: { recursive: 1 },
        headers: buildAuthHeaders(),
      }
    );

    const rawTree = Array.isArray(response.data?.tree) ? response.data.tree : [];
    const allSupportedFiles = filterSupportedTreeEntries(rawTree);
    const { files, totalSupportedFileCount, fileListTruncated } =
      capSupportedFiles(allSupportedFiles, maxFiles);

    return {
      files,
      totalSupportedFileCount,
      fileListTruncated,
      totalTreeEntries: rawTree.length,
      truncated: Boolean(response.data?.truncated),
      rateLimit: extractRateLimit(response.headers),
    };
  } catch (error) {
    throw mapGitHubError(error, 'tree');
  }
};

/**
 * Validates and decodes a GitHub Contents API file payload into UTF-8 text.
 * Separated from network calls so size and binary-file guards are directly unit-testable.
 */
export const decodeGitHubFilePayload = (data, fallbackPath = '') => {
  if (!data || Array.isArray(data) || data.type !== 'file') {
    throw new AppError(
      'Selected path is not a regular file.',
      400,
      'NOT_A_FILE'
    );
  }

  if (typeof data.size === 'number' && data.size > MAX_FILE_SIZE_BYTES) {
    throw new AppError(
      `File exceeds the ${Math.round(MAX_FILE_SIZE_BYTES / 1024)} KB preview limit.`,
      413,
      'FILE_TOO_LARGE'
    );
  }

  if (data.encoding !== 'base64' || typeof data.content !== 'string') {
    throw new AppError(
      'File content is too large or in an unsupported encoding for inline preview.',
      413,
      'UNSUPPORTED_FILE_ENCODING'
    );
  }

  const buffer = Buffer.from(data.content, 'base64');

  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new AppError(
      `File exceeds the ${Math.round(MAX_FILE_SIZE_BYTES / 1024)} KB preview limit.`,
      413,
      'FILE_TOO_LARGE'
    );
  }

  // Null bytes reliably indicate binary data rather than UTF-8 source text.
  if (buffer.includes(0)) {
    throw new AppError(
      'Binary files cannot be displayed in the source viewer.',
      415,
      'BINARY_FILE'
    );
  }

  const resolvedPath = data.path || fallbackPath;
  const resolvedName = data.name || path.posix.basename(resolvedPath);

  return {
    path: resolvedPath,
    name: resolvedName,
    extension: path.posix.extname(resolvedName).toLowerCase(),
    sha: data.sha,
    size: data.size ?? buffer.length,
    content: buffer.toString('utf8'),
  };
};

/**
 * Fetches and safely decodes a single source file from GitHub Contents API.
 * Enforces path validation, size limits, and binary-file detection.
 */
export const fetchFileContent = async ({ owner, repo, path: filePath, ref }) => {
  const safeOwner = validateOwner(owner);
  const safeRepo = validateRepoName(repo);
  const safePath = validateRepoFilePath(filePath);
  const safeRef = ref ? validateGitRef(ref) : undefined;

  await ensurePublicRepository(safeOwner, safeRepo);

  const fileCacheKey = `${getVisibilityCacheKey(safeOwner, safeRepo)}@${safeRef || ''}:${safePath}`;
  const cachedFile = fileContentCache.get(fileCacheKey);
  if (cachedFile) {
    return {
      file: cachedFile,
      rateLimit: lastKnownRateLimit,
      cached: true,
    };
  }

  const encodedPath = safePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');

  try {
    const response = await githubClient.get(
      `/repos/${encodeURIComponent(safeOwner)}/${encodeURIComponent(safeRepo)}/contents/${encodedPath}`,
      {
        params: safeRef ? { ref: safeRef } : undefined,
        headers: buildAuthHeaders(),
      }
    );

    const file = decodeGitHubFilePayload(response.data, safePath);
    fileContentCache.set(fileCacheKey, file);

    return {
      file,
      rateLimit: extractRateLimit(response.headers),
      cached: false,
    };
  } catch (error) {
    throw mapGitHubError(error, 'file');
  }
};

/**
 * Inspects a public repository (metadata + filtered JS/TS tree) with short-TTL caching
 * so repeated lookups of the same repository do not burn GitHub API quota.
 */
export const inspectPublicRepository = async (owner, repo) => {
  const safeOwner = validateOwner(owner);
  const safeRepo = validateRepoName(repo);
  const cacheKey = getVisibilityCacheKey(safeOwner, safeRepo);

  const cachedResult = repoInspectCache.get(cacheKey);
  if (cachedResult) {
    return {
      ...cachedResult,
      rateLimit: lastKnownRateLimit,
      cached: true,
    };
  }

  const { metadata, rateLimit: metaRateLimit } = await fetchRepoMetadata(
    safeOwner,
    safeRepo
  );

  const {
    files,
    totalSupportedFileCount,
    fileListTruncated,
    totalTreeEntries,
    truncated,
    rateLimit: treeRateLimit,
  } = await fetchFilteredRepoTree(
    metadata.owner,
    metadata.repo,
    metadata.defaultBranch
  );

  const payload = {
    repository: metadata,
    tree: {
      supportedFileCount: files.length,
      totalSupportedFileCount,
      fileListTruncated,
      totalTreeEntries,
      truncated,
      isComplete: !truncated && !fileListTruncated,
      files,
    },
  };

  repoInspectCache.set(cacheKey, payload);
  repoInspectCache.set(
    getVisibilityCacheKey(metadata.owner, metadata.repo),
    payload
  );

  return {
    ...payload,
    rateLimit: treeRateLimit || metaRateLimit,
    cached: false,
  };
};
