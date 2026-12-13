import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractFileDependencies,
  getBabelPluginsForFile,
} from '../src/services/analysis/astDependencyExtractor.js';

describe('getBabelPluginsForFile', () => {
  it('enables jsx on .js/.jsx and disables jsx on .ts', () => {
    assert.deepEqual(getBabelPluginsForFile('src/App.js'), ['jsx']);
    assert.deepEqual(getBabelPluginsForFile('src/App.jsx'), ['jsx']);
    assert.deepEqual(getBabelPluginsForFile('src/types.ts'), ['typescript']);
    assert.deepEqual(getBabelPluginsForFile('src/Button.tsx'), [
      'typescript',
      'jsx',
    ]);
  });
});

describe('extractFileDependencies', () => {
  it('extracts ES module imports, re-exports, and declared exports', () => {
    const code = `
      import React, { useState } from 'react';
      import * as utils from './utils';
      import './styles.css';
      export { helper } from './helper';
      export * from './constants';
      export const VERSION = '1.0.0';
      export default function App() {}
    `;

    const result = extractFileDependencies(code, 'src/App.jsx');
    assert.equal(result.parseSuccess, true);
    assert.deepEqual(result.parseErrors, []);
    assert.deepEqual(result.uniqueSpecifiers, [
      'react',
      './utils',
      './styles.css',
      './helper',
      './constants',
    ]);
    assert.equal(result.imports[0].kind, 'esm-import');
    assert.equal(result.imports[3].kind, 're-export');
    assert.deepEqual(
      result.exports.map((e) => ({ kind: e.kind, names: e.names })),
      [
        { kind: 're-export', names: ['helper'] },
        { kind: 'all', names: ['*'] },
        { kind: 'named', names: ['VERSION'] },
        { kind: 'default', names: ['App'] },
      ]
    );
  });

  it('extracts CommonJS require() and static dynamic import() calls while skipping non-literal calls', () => {
    const code = `
      const fs = require('node:fs');
      const local = require('./localHelper');
      const dynamicName = './other';
      const ignored = require(dynamicName);

      async function loadLazy() {
        const mod = await import(\`./lazyModule\`);
        return mod;
      }
    `;

    const result = extractFileDependencies(code, 'server/index.js');
    assert.equal(result.parseSuccess, true);
    assert.deepEqual(result.uniqueSpecifiers, [
      'node:fs',
      './localHelper',
      './lazyModule',
    ]);
    assert.equal(result.skippedDynamicCount, 1);
    assert.equal(result.imports[1].kind, 'commonjs-require');
    assert.equal(result.imports[2].kind, 'dynamic-import');
  });

  it('parses JSX inside .js files cleanly', () => {
    const code = `
      import Header from './Header';
      export function Page() {
        return <Header title="ChangeLens" />;
      }
    `;

    const result = extractFileDependencies(code, 'src/Page.js');
    assert.equal(result.parseSuccess, true);
    assert.deepEqual(result.uniqueSpecifiers, ['./Header']);
    assert.deepEqual(result.exports[0].names, ['Page']);
  });

  it('parses TypeScript angle-bracket assertions in .ts and JSX+TS in .tsx', () => {
    const tsCode = `
      import type { User } from './types';
      import { fetchUser } from './api';
      export interface Profile { user: User }
      const raw: unknown = {};
      export const castUser = <User>raw;
    `;

    const tsResult = extractFileDependencies(tsCode, 'src/service.ts');
    assert.equal(tsResult.parseSuccess, true);
    assert.deepEqual(tsResult.uniqueSpecifiers, ['./types', './api']);
    assert.equal(tsResult.imports[0].importKind, 'type');
    assert.equal(tsResult.imports[1].importKind, 'value');

    const tsxCode = `
      import React from 'react';
      import { Card } from './Card';
      type Props = { label: string };
      export const Badge = ({ label }: Props) => <Card>{label}</Card>;
    `;

    const tsxResult = extractFileDependencies(tsxCode, 'src/Badge.tsx');
    assert.equal(tsxResult.parseSuccess, true);
    assert.deepEqual(tsxResult.uniqueSpecifiers, ['react', './Card']);
    assert.deepEqual(tsxResult.exports[0].names, ['Badge']);
  });

  it('reports fatal syntax errors gracefully without crashing', () => {
    const fatalCode = `
      import { good } from './good';
      const x = ;
    `;

    const result = extractFileDependencies(fatalCode, 'src/broken.js');
    assert.equal(result.parseSuccess, false);
    assert.ok(result.parseErrors.length > 0);
    assert.deepEqual(result.uniqueSpecifiers, []);
  });

  it('recovers partial dependencies on non-fatal syntax errors via errorRecovery', () => {
    const recoverableCode = `
      import { good } from './good';
      let duplicate = 1;
      let duplicate = 2;
    `;

    const result = extractFileDependencies(recoverableCode, 'src/recoverable.js');
    assert.equal(result.parseSuccess, false);
    assert.ok(result.parseErrors.length > 0);
    assert.deepEqual(result.uniqueSpecifiers, ['./good']);
  });
});
