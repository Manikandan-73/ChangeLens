import path from 'node:path';

export const RESOLUTION_EXTENSIONS = ['.js', '.jsx', '.ts', '.tsx'];

export const ASSET_EXTENSIONS = new Set([
  '.css',
  '.scss',
  '.sass',
  '.less',
  '.styl',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.ico',
  '.json',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.otf',
  '.mp4',
  '.webm',
  '.mp3',
  '.wav',
  '.txt',
  '.md',
]);

const TS_REMAP_CANDIDATES = {
  '.js': ['.ts', '.tsx'],
  '.jsx': ['.tsx'],
  '.mjs': ['.mts'],
  '.cjs': ['.cts'],
};

/**
 * Normalizes a list or Set of Phase 2 tree entries / file paths into a Set<string>
 * of POSIX repository-relative paths for O(1) resolution lookups.
 */
export const createRepoFileSet = (knownFiles = []) => {
  if (knownFiles instanceof Set) {
    return knownFiles;
  }

  const fileSet = new Set();
  for (const item of knownFiles) {
    const filePath = typeof item === 'string' ? item : item?.path;
    if (typeof filePath === 'string' && filePath.trim()) {
      fileSet.add(filePath.replace(/\\/g, '/').replace(/^\/+/, ''));
    }
  }
  return fileSet;
};

/**
 * Extracts the npm/built-in package name from a bare import specifier.
 * Examples: 'react' -> 'react', '@babel/parser' -> '@babel/parser',
 * 'lodash/debounce' -> 'lodash', 'node:fs' -> 'node:fs'.
 */
export const extractExternalPackageName = (specifier) => {
  if (specifier.startsWith('node:')) {
    return specifier;
  }
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return specifier.split('/')[0];
};

/**
 * Checks whether a specifier is a relative module path (./, ../, ., ..).
 */
export const isRelativeSpecifier = (specifier) =>
  specifier === '.' ||
  specifier === '..' ||
  specifier.startsWith('./') ||
  specifier.startsWith('../');

/**
 * Safely resolves a relative specifier against the importing file's directory
 * using POSIX segments, rejecting any path traversal above the repository root.
 */
const resolveRelativeCandidateBase = (fromFilePath, cleanSpecifier) => {
  if (cleanSpecifier.includes('\\') || cleanSpecifier.includes('\0')) {
    return { errorReason: 'INVALID_PATH_CHARACTERS', candidateBase: null };
  }

  const normalizedFrom = fromFilePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const fromDir = path.posix.dirname(normalizedFrom);
  const stack = fromDir === '.' ? [] : fromDir.split('/').filter(Boolean);

  for (const segment of cleanSpecifier.split('/')) {
    if (!segment || segment === '.') {
      continue;
    }
    if (segment === '..') {
      if (stack.length === 0) {
        return { errorReason: 'ESCAPES_REPO_ROOT', candidateBase: null };
      }
      stack.pop();
      continue;
    }
    stack.push(segment);
  }

  return {
    errorReason: null,
    candidateBase: stack.length === 0 ? '.' : stack.join('/'),
  };
};

/**
 * Resolves a single import specifier from `fromFilePath` against `knownFiles`.
 * Pure function: performs no filesystem or network access.
 */
export const resolveImportPath = (fromFilePath, specifier, knownFiles) => {
  if (typeof specifier !== 'string' || !specifier.trim()) {
    return {
      specifier,
      status: 'unresolved',
      resolvedPath: null,
      reason: 'EMPTY_SPECIFIER',
    };
  }

  const trimmed = specifier.trim();
  if (trimmed.includes('\\') || trimmed.includes('\0')) {
    return {
      specifier,
      status: 'unresolved',
      resolvedPath: null,
      reason: 'INVALID_PATH_CHARACTERS',
    };
  }

  // Strip Vite/Webpack query or hash suffixes (e.g. './logo.svg?react')
  const cleanSpecifier = trimmed.split(/[?#]/)[0];

  if (!cleanSpecifier) {
    return {
      specifier,
      status: 'unresolved',
      resolvedPath: null,
      reason: 'EMPTY_SPECIFIER',
    };
  }

  if (!isRelativeSpecifier(cleanSpecifier)) {
    if (
      cleanSpecifier.startsWith('/') ||
      /^[a-zA-Z]:[\\/]/.test(cleanSpecifier) ||
      cleanSpecifier.includes('\\')
    ) {
      return {
        specifier,
        status: 'unresolved',
        resolvedPath: null,
        reason: 'ABSOLUTE_OR_UNSUPPORTED_PATH',
      };
    }

    return {
      specifier,
      status: 'external',
      resolvedPath: null,
      packageName: extractExternalPackageName(cleanSpecifier),
    };
  }

  const fileSet = createRepoFileSet(knownFiles);
  const { errorReason, candidateBase } = resolveRelativeCandidateBase(
    fromFilePath,
    cleanSpecifier
  );

  if (errorReason) {
    return {
      specifier,
      status: 'unresolved',
      resolvedPath: null,
      reason: errorReason,
    };
  }

  // 1. Exact file match (e.g., './utils.js' or './Button.tsx')
  if (candidateBase !== '.' && fileSet.has(candidateBase)) {
    return {
      specifier,
      status: 'resolved',
      resolvedPath: candidateBase,
      strategy: 'exact',
      ambiguous: false,
    };
  }

  const ext = candidateBase === '.' ? '' : path.posix.extname(candidateBase).toLowerCase();

  // 2. Non-JavaScript/TypeScript static assets (CSS, images, fonts, JSON)
  if (ext && ASSET_EXTENSIONS.has(ext)) {
    return {
      specifier,
      status: 'asset',
      resolvedPath: null,
      assetPath: candidateBase,
      extension: ext,
    };
  }

  // 3. TypeScript ESM extension remapping (e.g., './foo.js' -> './foo.ts' or './foo.tsx')
  if (ext && TS_REMAP_CANDIDATES[ext]) {
    const baseWithoutExt = candidateBase.slice(0, -ext.length);
    const matches = TS_REMAP_CANDIDATES[ext]
      .map((tsExt) => `${baseWithoutExt}${tsExt}`)
      .filter((candidate) => fileSet.has(candidate));

    if (matches.length > 0) {
      return {
        specifier,
        status: 'resolved',
        resolvedPath: matches[0],
        strategy: 'ts-extension-remap',
        ambiguous: matches.length > 1,
        ...(matches.length > 1 ? { candidates: matches } : {}),
      };
    }
  }

  // 4. Extension append (e.g., './utils' -> './utils.js', '.jsx', '.ts', '.tsx')
  if (candidateBase !== '.') {
    const extensionMatches = RESOLUTION_EXTENSIONS.map(
      (candidateExt) => `${candidateBase}${candidateExt}`
    ).filter((candidate) => fileSet.has(candidate));

    if (extensionMatches.length > 0) {
      // Also check if an index file exists with the same directory name for ambiguity reporting
      const indexMatches = RESOLUTION_EXTENSIONS.map(
        (candidateExt) => `${candidateBase}/index${candidateExt}`
      ).filter((candidate) => fileSet.has(candidate));
      const allCandidates = [...extensionMatches, ...indexMatches];

      return {
        specifier,
        status: 'resolved',
        resolvedPath: extensionMatches[0],
        strategy: 'extension',
        ambiguous: allCandidates.length > 1,
        ...(allCandidates.length > 1 ? { candidates: allCandidates } : {}),
      };
    }
  }

  // 5. Directory index resolution (e.g., './utils' -> './utils/index.js')
  const indexMatches = RESOLUTION_EXTENSIONS.map((candidateExt) =>
    candidateBase === '.'
      ? `index${candidateExt}`
      : `${candidateBase}/index${candidateExt}`
  ).filter((candidate) => fileSet.has(candidate));

  if (indexMatches.length > 0) {
    return {
      specifier,
      status: 'resolved',
      resolvedPath: indexMatches[0],
      strategy: 'index',
      ambiguous: indexMatches.length > 1,
      ...(indexMatches.length > 1 ? { candidates: indexMatches } : {}),
    };
  }

  // 6. Unresolved relative import
  return {
    specifier,
    status: 'unresolved',
    resolvedPath: null,
    reason: 'FILE_NOT_FOUND',
    candidateBase,
  };
};

/**
 * Resolves all extracted imports for a single parsed file into categorized outputs
 * ready for Phase 3.3 dependency graph construction.
 */
export const resolveFileDependencies = (extractedFile, knownFiles) => {
  const fileSet = createRepoFileSet(knownFiles);
  const resolvedImports = [];
  const resolvedDependenciesSet = new Set();
  const externalSet = new Set();
  const assetDependenciesSet = new Set();
  const unresolvedImports = [];

  for (const importItem of extractedFile?.imports || []) {
    const resolution = resolveImportPath(
      extractedFile.filePath,
      importItem.specifier,
      fileSet
    );

    const entry = {
      ...importItem,
      ...resolution,
    };
    resolvedImports.push(entry);

    if (resolution.status === 'resolved' && resolution.resolvedPath) {
      resolvedDependenciesSet.add(resolution.resolvedPath);
    } else if (resolution.status === 'external') {
      externalSet.add(resolution.packageName);
    } else if (resolution.status === 'asset') {
      assetDependenciesSet.add(resolution.assetPath);
    } else if (resolution.status === 'unresolved') {
      unresolvedImports.push(entry);
    }
  }

  return {
    filePath: extractedFile.filePath,
    resolvedDependencies: [...resolvedDependenciesSet],
    resolvedImports,
    externalDependencies: [...externalSet],
    assetDependencies: [...assetDependenciesSet],
    unresolvedImports,
  };
};
