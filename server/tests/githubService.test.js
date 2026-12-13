import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertPublicRepoMetadata,
  capSupportedFiles,
  decodeGitHubFilePayload,
  filterSupportedTreeEntries,
  isIgnoredRepoPath,
  isSupportedSourceFile,
  MAX_FILE_SIZE_BYTES,
} from '../src/services/githubService.js';

describe('githubService tree filtering', () => {
  it('recognizes supported JS/TS extensions and excludes .d.ts', () => {
    assert.equal(isSupportedSourceFile('src/App.jsx'), true);
    assert.equal(isSupportedSourceFile('src/index.js'), true);
    assert.equal(isSupportedSourceFile('src/types.ts'), true);
    assert.equal(isSupportedSourceFile('src/Button.tsx'), true);
    assert.equal(isSupportedSourceFile('src/types.d.ts'), false);
    assert.equal(isSupportedSourceFile('README.md'), false);
    assert.equal(isSupportedSourceFile('styles.css'), false);
  });

  it('ignores build and dependency directories by exact folder segment', () => {
    assert.equal(isIgnoredRepoPath('node_modules/react/index.js'), true);
    assert.equal(isIgnoredRepoPath('client/dist/assets/index.js'), true);
    assert.equal(isIgnoredRepoPath('build/bundle.js'), true);
    assert.equal(isIgnoredRepoPath('src/utils/buildHelper.js'), false);
  });

  it('filters, normalizes, flags oversized blobs, and sorts results', () => {
    const rawTree = [
      { path: 'src', type: 'tree', sha: 'tree1' },
      { path: 'src/z.ts', type: 'blob', sha: 'sha1', size: 120 },
      { path: 'src/a.jsx', type: 'blob', sha: 'sha2', size: 600 * 1024 },
      { path: 'node_modules/pkg/index.js', type: 'blob', sha: 'sha3', size: 50 },
      { path: 'src/global.d.ts', type: 'blob', sha: 'sha4', size: 80 },
      { path: 'logo.png', type: 'blob', sha: 'sha5', size: 2048 },
    ];

    const filtered = filterSupportedTreeEntries(rawTree);
    assert.equal(filtered.length, 2);
    assert.deepEqual(filtered[0], {
      path: 'src/a.jsx',
      name: 'a.jsx',
      extension: '.jsx',
      sha: 'sha2',
      size: 600 * 1024,
      isTooLarge: true,
    });
    assert.deepEqual(filtered[1], {
      path: 'src/z.ts',
      name: 'z.ts',
      extension: '.ts',
      sha: 'sha1',
      size: 120,
      isTooLarge: false,
    });
  });
});

describe('decodeGitHubFilePayload', () => {
  it('decodes base64 UTF-8 source files cleanly', () => {
    const source = 'export const greet = () => "Hello";\n';
    const file = decodeGitHubFilePayload({
      type: 'file',
      name: 'greet.js',
      path: 'src/greet.js',
      sha: 'abc123',
      size: source.length,
      encoding: 'base64',
      content: Buffer.from(source, 'utf8').toString('base64'),
    });

    assert.equal(file.path, 'src/greet.js');
    assert.equal(file.extension, '.js');
    assert.equal(file.content, source);
  });

  it('rejects files larger than MAX_FILE_SIZE_BYTES', () => {
    assert.throws(
      () =>
        decodeGitHubFilePayload({
          type: 'file',
          name: 'bundle.js',
          path: 'bundle.js',
          size: MAX_FILE_SIZE_BYTES + 1,
          encoding: 'base64',
          content: '',
        }),
      { statusCode: 413, code: 'FILE_TOO_LARGE' }
    );
  });

  it('rejects binary payloads containing null bytes', () => {
    const binaryBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]);
    assert.throws(
      () =>
        decodeGitHubFilePayload({
          type: 'file',
          name: 'weird.js',
          path: 'weird.js',
          size: binaryBuffer.length,
          encoding: 'base64',
          content: binaryBuffer.toString('base64'),
        }),
      { statusCode: 415, code: 'BINARY_FILE' }
    );
  });

  it('rejects directory listings or non-file entries', () => {
    assert.throws(() => decodeGitHubFilePayload([{ name: 'a.js' }]), {
      statusCode: 400,
      code: 'NOT_A_FILE',
    });
  });
});

describe('assertPublicRepoMetadata', () => {
  it('allows public repository metadata', () => {
    assert.doesNotThrow(() =>
      assertPublicRepoMetadata({ full_name: 'expressjs/cors', private: false })
    );
  });

  it('rejects private repositories with 404 REPO_NOT_FOUND to avoid enumeration', () => {
    assert.throws(
      () => assertPublicRepoMetadata({ full_name: 'org/secret', private: true }),
      { statusCode: 404, code: 'REPO_NOT_FOUND' }
    );
  });
});

describe('capSupportedFiles', () => {
  it('caps large file lists and sets fileListTruncated accurately', () => {
    const sample = [
      { path: 'a.js' },
      { path: 'b.js' },
      { path: 'c.js' },
    ];
    const capped = capSupportedFiles(sample, 2);
    assert.equal(capped.files.length, 2);
    assert.equal(capped.totalSupportedFileCount, 3);
    assert.equal(capped.fileListTruncated, true);

    const uncapped = capSupportedFiles(sample, 5);
    assert.equal(uncapped.files.length, 3);
    assert.equal(uncapped.fileListTruncated, false);
  });
});
