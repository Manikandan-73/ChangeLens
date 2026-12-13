import { AppError } from './AppError.js';

const ALLOWED_GITHUB_HOSTS = new Set(['github.com', 'www.github.com']);
const OWNER_PATTERN = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;
const REPO_PATTERN = /^[a-zA-Z0-9._-]{1,100}$/;
const REF_PATTERN = /^[a-zA-Z0-9._/-]{1,200}$/;
const MAX_URL_LENGTH = 300;
const MAX_PATH_LENGTH = 500;

/**
 * Validates a GitHub owner/organization name against GitHub naming rules.
 */
export const validateOwner = (owner) => {
  if (typeof owner !== 'string' || !OWNER_PATTERN.test(owner)) {
    throw new AppError(
      'Invalid GitHub repository owner name.',
      400,
      'INVALID_OWNER'
    );
  }
  return owner;
};

/**
 * Validates a GitHub repository name and rejects dot-only path segments.
 */
export const validateRepoName = (repo) => {
  if (
    typeof repo !== 'string' ||
    repo === '.' ||
    repo === '..' ||
    !REPO_PATTERN.test(repo)
  ) {
    throw new AppError(
      'Invalid GitHub repository name.',
      400,
      'INVALID_REPO_NAME'
    );
  }
  return repo;
};

/**
 * Validates a branch/ref name to prevent path or URL manipulation.
 */
export const validateGitRef = (ref) => {
  if (
    typeof ref !== 'string' ||
    !REF_PATTERN.test(ref) ||
    ref.startsWith('/') ||
    ref.endsWith('/') ||
    ref.includes('..') ||
    ref.includes('//')
  ) {
    throw new AppError('Invalid Git branch or ref name.', 400, 'INVALID_REF');
  }
  return ref;
};

/**
 * Validates a repository-relative file path before passing it to GitHub Contents API.
 * Blocks path traversal, absolute paths, backslashes, and query/fragment injection.
 */
export const validateRepoFilePath = (filePath) => {
  if (typeof filePath !== 'string') {
    throw new AppError('File path must be a string.', 400, 'INVALID_FILE_PATH');
  }

  const trimmed = filePath.trim();

  if (
    !trimmed ||
    trimmed.length > MAX_PATH_LENGTH ||
    trimmed.startsWith('/') ||
    trimmed.endsWith('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0') ||
    trimmed.includes('?') ||
    trimmed.includes('#')
  ) {
    throw new AppError('Invalid repository file path.', 400, 'INVALID_FILE_PATH');
  }

  const segments = trimmed.split('/');
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..') {
      throw new AppError(
        'File path contains forbidden traversal or empty segments.',
        400,
        'INVALID_FILE_PATH'
      );
    }
  }

  return trimmed;
};

/**
 * Strictly parses and validates a public GitHub repository URL.
 * Enforces HTTPS + github.com host allowlist to prevent SSRF and arbitrary URL fetching.
 * Never returns the raw user URL for outbound HTTP requests; callers must reconstruct
 * API URLs from the validated { owner, repo } fields.
 */
export const parseGitHubRepoUrl = (rawUrl) => {
  if (typeof rawUrl !== 'string') {
    throw new AppError(
      'Repository URL is required.',
      400,
      'INVALID_REPO_URL'
    );
  }

  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH || /\s/.test(trimmed)) {
    throw new AppError(
      'Please enter a valid GitHub repository URL (e.g. https://github.com/owner/repo).',
      400,
      'INVALID_REPO_URL'
    );
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError(
      'Malformed URL. Expected format: https://github.com/owner/repository',
      400,
      'INVALID_REPO_URL'
    );
  }

  if (parsed.protocol !== 'https:') {
    throw new AppError(
      'Only HTTPS GitHub URLs are supported (https://github.com/owner/repository).',
      400,
      'INVALID_REPO_URL'
    );
  }

  if (parsed.username || parsed.password || parsed.port) {
    throw new AppError(
      'Repository URL must not include credentials or custom ports.',
      400,
      'INVALID_REPO_URL'
    );
  }

  if (!ALLOWED_GITHUB_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new AppError(
      'Only github.com repository URLs are allowed.',
      400,
      'UNSUPPORTED_HOST'
    );
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length !== 2) {
    throw new AppError(
      'Please provide a repository root URL in the format https://github.com/owner/repository.',
      400,
      'INVALID_REPO_URL'
    );
  }

  const owner = validateOwner(segments[0]);
  const rawRepo = segments[1].endsWith('.git')
    ? segments[1].slice(0, -4)
    : segments[1];
  const repo = validateRepoName(rawRepo);

  return {
    owner,
    repo,
    normalizedUrl: `https://github.com/${owner}/${repo}`,
  };
};
