import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildEgoGraphLayout, getShortLabel } from '../src/utils/egoGraphLayout.js';

describe('buildEgoGraphLayout', () => {
  it('organizes upstream imports, target file, direct dependents, and transitive dependents into columns', () => {
    const layout = buildEgoGraphLayout({
      targetFile: 'src/utils/format.ts',
      directDependencies: ['src/utils/constants.ts'],
      directDependents: ['src/components/Header.tsx'],
      transitiveDependents: [
        { filePath: 'src/pages/HomePage.jsx', depth: 2, via: 'src/components/Header.tsx' },
        { filePath: 'src/App.jsx', depth: 3, via: 'src/pages/HomePage.jsx' },
      ],
    });

    assert.equal(layout.columns.length, 5);
    assert.deepEqual(
      layout.columns.map((c) => c.key),
      ['upstream', 'target', 'depth-1', 'depth-2', 'depth-3']
    );
    assert.equal(layout.nodes.length, 5);
    assert.equal(layout.edges.length, 4);
    assert.equal(layout.hasHiddenNodes, false);

    const targetNode = layout.nodes.find((n) => n.role === 'target');
    assert.equal(targetNode.filePath, 'src/utils/format.ts');
    assert.ok(layout.edges.some((e) => e.kind === 'upstream' && e.to.filePath === 'src/utils/format.ts'));
    assert.ok(layout.edges.some((e) => e.kind === 'impact' && e.to.filePath === 'src/App.jsx'));
  });

  it('caps nodes per column and flags hasHiddenNodes for very wide dependency fan-outs', () => {
    const manyDirect = Array.from({ length: 14 }, (_, i) => `src/comp${i}.jsx`);
    const layout = buildEgoGraphLayout({
      targetFile: 'src/core.js',
      directDependencies: [],
      directDependents: manyDirect,
      transitiveDependents: [],
    });

    assert.equal(layout.hasHiddenNodes, true);
    assert.equal(layout.columns[1].hiddenCount, 4);
    assert.equal(layout.nodes.filter((n) => n.role === 'direct').length, 10);
  });

  it('keeps short labels intact and bounds long paths within node width while preserving full filePath', () => {
    assert.equal(getShortLabel('src/App.jsx'), 'src/App.jsx');
    assert.equal(getShortLabel('server/src/utils/AppError.js'), '…/utils/AppError.js');
    assert.equal(
      getShortLabel('server/src/services/analysis/repoAnalysisService.js'),
      '…/repoAnalysisService.js'
    );

    const longSingleSegment = 'extremelyLongComponentImplementationFileNameHere.tsx';
    const truncated = getShortLabel(longSingleSegment);
    assert.ok(truncated.length <= 26);
    assert.ok(truncated.includes('…'));
    assert.ok(truncated.endsWith('.tsx'));

    const layout = buildEgoGraphLayout({
      targetFile: 'server/src/services/analysis/astDependencyExtractor.js',
      directDependencies: [],
      directDependents: ['server/src/services/analysis/repoAnalysisService.js'],
      transitiveDependents: [],
    });

    const targetNode = layout.nodes.find((n) => n.role === 'target');
    const directNode = layout.nodes.find((n) => n.role === 'direct');
    assert.equal(targetNode.filePath, 'server/src/services/analysis/astDependencyExtractor.js');
    assert.ok(targetNode.label.length <= 26);
    assert.equal(directNode.filePath, 'server/src/services/analysis/repoAnalysisService.js');
    assert.equal(directNode.label, '…/repoAnalysisService.js');
  });
});
