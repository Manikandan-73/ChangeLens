import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseGitHubRepoUrl,
  validateGitRef,
  validateRepoFilePath,
} from '../src/utils/githubUrlValidator.js';

describe('parseGitHubRepoUrl', () => {
  it('accepts a standard public GitHub URL', () => {
    const result = parseGitHubRepoUrl('https://github.com/facebook/react');
    assert.deepEqual(result, {
      owner: 'facebook',
      repo: 'react',
      normalizedUrl: 'https://github.com/facebook/react',
    });
  });

  it('strips trailing slash and .git suffix', () => {
    const result = parseGitHubRepoUrl('  https://www.github.com/vercel/next.js.git/  ');
    assert.deepEqual(result, {
      owner: 'vercel',
      repo: 'next.js',
      normalizedUrl: 'https://github.com/vercel/next.js',
    });
  });

  it('rejects non-HTTPS and local/private SSRF targets', () => {
    const badInputs = [
      'http://github.com/facebook/react',
      'http://127.0.0.1:5000/facebook/react',
      'https://169.254.169.254/latest/meta-data',
      'file:///etc/passwd',
      'https://evil.com/facebook/react',
      'https://github.com.evil.com/facebook/react',
      'https://user:pass@github.com/facebook/react',
      'https://github.com:8443/facebook/react',
    ];

    for (const input of badInputs) {
      assert.throws(() => parseGitHubRepoUrl(input), { statusCode: 400 });
    }
  });

  it('rejects incomplete or overly deep URLs', () => {
    assert.throws(() => parseGitHubRepoUrl(''), { statusCode: 400 });
    assert.throws(() => parseGitHubRepoUrl('https://github.com/facebook'), { statusCode: 400 });
    assert.throws(
      () => parseGitHubRepoUrl('https://github.com/facebook/react/tree/main'),
      { statusCode: 400 }
    );
  });
});

describe('validateRepoFilePath', () => {
  it('accepts valid POSIX relative file paths', () => {
    assert.equal(validateRepoFilePath('src/components/App.jsx'), 'src/components/App.jsx');
    assert.equal(validateRepoFilePath('index.ts'), 'index.ts');
  });

  it('rejects traversal, backslashes, and absolute paths', () => {
    const badPaths = [
      '../secret.js',
      'src/../../etc/passwd',
      '/src/App.jsx',
      'src\\App.jsx',
      'src//App.jsx',
      'src/App.jsx?raw=1',
      '',
    ];

    for (const badPath of badPaths) {
      assert.throws(() => validateRepoFilePath(badPath), { statusCode: 400 });
    }
  });
});

describe('validateGitRef', () => {
  it('accepts standard branch names and rejects traversal', () => {
    assert.equal(validateGitRef('main'), 'main');
    assert.equal(validateGitRef('feature/phase-2'), 'feature/phase-2');
    assert.throws(() => validateGitRef('../main'), { statusCode: 400 });
  });
});
