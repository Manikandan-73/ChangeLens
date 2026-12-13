import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createRepoFileSet,
  resolveFileDependencies,
  resolveImportPath,
} from '../src/services/analysis/modulePathResolver.js';

const SAMPLE_TREE = [
  { path: 'index.js' },
  { path: 'src/App.jsx' },
  { path: 'src/components/Button.tsx' },
  { path: 'src/components/Card.jsx' },
  { path: 'src/utils/index.js' },
  { path: 'src/utils/format.ts' },
  { path: 'src/services/api.js' },
  { path: 'src/pages/HomePage.jsx' },
  { path: 'src/legacy/mixed.js' },
  { path: 'src/legacy/mixed.ts' },
  { path: 'src/dual/widget.js' },
  { path: 'src/dual/widget/index.js' },
];

describe('modulePathResolver', () => {
  const fileSet = createRepoFileSet(SAMPLE_TREE);

  it('resolves exact POSIX file paths', () => {
    const res = resolveImportPath('src/App.jsx', './services/api.js', fileSet);
    assert.deepEqual(res, {
      specifier: './services/api.js',
      status: 'resolved',
      resolvedPath: 'src/services/api.js',
      strategy: 'exact',
      ambiguous: false,
    });
  });

  it('resolves .js, .jsx, .ts, and .tsx extensions automatically', () => {
    assert.equal(
      resolveImportPath('src/App.jsx', './utils/format', fileSet).resolvedPath,
      'src/utils/format.ts'
    );
    assert.equal(
      resolveImportPath('src/App.jsx', './components/Card', fileSet).resolvedPath,
      'src/components/Card.jsx'
    );
    assert.equal(
      resolveImportPath('src/App.jsx', './components/Button', fileSet).resolvedPath,
      'src/components/Button.tsx'
    );
    assert.equal(
      resolveImportPath('src/App.jsx', './services/api', fileSet).resolvedPath,
      'src/services/api.js'
    );
  });

  it('resolves directory index files and current-directory dot imports', () => {
    const indexRes = resolveImportPath('src/App.jsx', './utils', fileSet);
    assert.equal(indexRes.status, 'resolved');
    assert.equal(indexRes.resolvedPath, 'src/utils/index.js');
    assert.equal(indexRes.strategy, 'index');

    const rootIndex = resolveImportPath('src/App.jsx', '..', fileSet);
    assert.equal(rootIndex.status, 'resolved');
    assert.equal(rootIndex.resolvedPath, 'index.js');
    assert.equal(rootIndex.strategy, 'index');
  });

  it('resolves parent-directory imports like ../components/Button', () => {
    const res = resolveImportPath(
      'src/pages/HomePage.jsx',
      '../components/Button',
      fileSet
    );
    assert.equal(res.status, 'resolved');
    assert.equal(res.resolvedPath, 'src/components/Button.tsx');
  });

  it('remaps TypeScript .js specifiers to .ts or .tsx source files when .js is absent', () => {
    const tsRes = resolveImportPath(
      'src/pages/HomePage.jsx',
      '../utils/format.js',
      fileSet
    );
    assert.equal(tsRes.status, 'resolved');
    assert.equal(tsRes.resolvedPath, 'src/utils/format.ts');
    assert.equal(tsRes.strategy, 'ts-extension-remap');

    const tsxRes = resolveImportPath(
      'src/pages/HomePage.jsx',
      '../components/Button.js',
      fileSet
    );
    assert.equal(tsxRes.status, 'resolved');
    assert.equal(tsxRes.resolvedPath, 'src/components/Button.tsx');
    assert.equal(tsxRes.strategy, 'ts-extension-remap');
  });

  it('prefers exact .js match over .ts remap when both exist, and flags ambiguity', () => {
    const exactJs = resolveImportPath('src/App.jsx', './legacy/mixed.js', fileSet);
    assert.equal(exactJs.resolvedPath, 'src/legacy/mixed.js');
    assert.equal(exactJs.strategy, 'exact');

    const ambiguousExt = resolveImportPath('src/App.jsx', './legacy/mixed', fileSet);
    assert.equal(ambiguousExt.status, 'resolved');
    assert.equal(ambiguousExt.resolvedPath, 'src/legacy/mixed.js');
    assert.equal(ambiguousExt.ambiguous, true);
    assert.deepEqual(ambiguousExt.candidates, [
      'src/legacy/mixed.js',
      'src/legacy/mixed.ts',
    ]);

    const fileVsDir = resolveImportPath('src/App.jsx', './dual/widget', fileSet);
    assert.equal(fileVsDir.resolvedPath, 'src/dual/widget.js');
    assert.equal(fileVsDir.ambiguous, true);
    assert.deepEqual(fileVsDir.candidates, [
      'src/dual/widget.js',
      'src/dual/widget/index.js',
    ]);
  });

  it('classifies external npm and Node built-in packages accurately', () => {
    assert.deepEqual(resolveImportPath('src/App.jsx', 'react', fileSet), {
      specifier: 'react',
      status: 'external',
      resolvedPath: null,
      packageName: 'react',
    });

    assert.deepEqual(
      resolveImportPath('src/App.jsx', '@babel/parser', fileSet),
      {
        specifier: '@babel/parser',
        status: 'external',
        resolvedPath: null,
        packageName: '@babel/parser',
      }
    );

    assert.deepEqual(
      resolveImportPath('src/App.jsx', 'lodash/debounce', fileSet),
      {
        specifier: 'lodash/debounce',
        status: 'external',
        resolvedPath: null,
        packageName: 'lodash',
      }
    );

    assert.deepEqual(resolveImportPath('index.js', 'node:fs', fileSet), {
      specifier: 'node:fs',
      status: 'external',
      resolvedPath: null,
      packageName: 'node:fs',
    });
  });

  it('classifies CSS, images, and query-suffixed static assets as assets', () => {
    const cssRes = resolveImportPath('src/App.jsx', './styles/global.css', fileSet);
    assert.equal(cssRes.status, 'asset');
    assert.equal(cssRes.assetPath, 'src/styles/global.css');

    const svgRes = resolveImportPath('src/App.jsx', './assets/logo.svg?react', fileSet);
    assert.equal(svgRes.status, 'asset');
    assert.equal(svgRes.assetPath, 'src/assets/logo.svg');
    assert.equal(svgRes.extension, '.svg');
  });

  it('marks missing relative files as unresolved', () => {
    const missing = resolveImportPath('src/App.jsx', './doesNotExist', fileSet);
    assert.equal(missing.status, 'unresolved');
    assert.equal(missing.resolvedPath, null);
    assert.equal(missing.reason, 'FILE_NOT_FOUND');
  });

  it('blocks path traversal outside the repository root and invalid paths', () => {
    const escapeRoot = resolveImportPath(
      'src/App.jsx',
      '../../etc/passwd',
      fileSet
    );
    assert.equal(escapeRoot.status, 'unresolved');
    assert.equal(escapeRoot.reason, 'ESCAPES_REPO_ROOT');

    const bounceEscape = resolveImportPath(
      'src/App.jsx',
      '../../src/App.jsx',
      fileSet
    );
    assert.equal(bounceEscape.status, 'unresolved');
    assert.equal(bounceEscape.reason, 'ESCAPES_REPO_ROOT');

    const absPath = resolveImportPath('src/App.jsx', '/src/App.jsx', fileSet);
    assert.equal(absPath.status, 'unresolved');
    assert.equal(absPath.reason, 'ABSOLUTE_OR_UNSUPPORTED_PATH');

    const backslash = resolveImportPath('src/App.jsx', '.\\utils', fileSet);
    assert.equal(backslash.status, 'unresolved');
    assert.equal(backslash.reason, 'INVALID_PATH_CHARACTERS');
  });

  it('aggregates all resolved, external, asset, and unresolved imports for a file', () => {
    const summary = resolveFileDependencies(
      {
        filePath: 'src/pages/HomePage.jsx',
        imports: [
          { specifier: 'react', kind: 'esm-import', line: 1 },
          { specifier: '../components/Button', kind: 'esm-import', line: 2 },
          { specifier: '../components/Button.js', kind: 'esm-import', line: 3 },
          { specifier: '../styles.css', kind: 'esm-import', line: 4 },
          { specifier: '../missing', kind: 'esm-import', line: 5 },
        ],
      },
      SAMPLE_TREE
    );

    assert.deepEqual(summary.resolvedDependencies, ['src/components/Button.tsx']);
    assert.deepEqual(summary.externalDependencies, ['react']);
    assert.deepEqual(summary.assetDependencies, ['src/styles.css']);
    assert.equal(summary.unresolvedImports.length, 1);
    assert.equal(summary.unresolvedImports[0].specifier, '../missing');
  });
});
