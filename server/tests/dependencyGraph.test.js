import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeFileImpact,
  buildDependencyGraph,
  detectCircularDependencies,
  getDirectDependencies,
  getDirectDependents,
  getTransitiveDependents,
  serializeDependencyGraph,
} from '../src/services/analysis/dependencyGraph.js';

describe('dependencyGraph', () => {
  it('builds directed forward and reverse edges for a simple chain', () => {
    // A -> B -> C (changing C impacts B at depth 1 and A at depth 2)
    const graph = buildDependencyGraph([
      { filePath: 'src/A.js', resolvedDependencies: ['src/B.js'] },
      { filePath: 'src/B.js', resolvedDependencies: ['src/C.js'] },
      { filePath: 'src/C.js', resolvedDependencies: [] },
    ]);

    assert.deepEqual(getDirectDependencies(graph, 'src/A.js'), ['src/B.js']);
    assert.deepEqual(getDirectDependents(graph, 'src/C.js'), ['src/B.js']);
    assert.deepEqual(getTransitiveDependents(graph, 'src/C.js'), [
      { filePath: 'src/B.js', depth: 1, via: 'src/C.js' },
      { filePath: 'src/A.js', depth: 2, via: 'src/B.js' },
    ]);
  });

  it('tracks multiple files depending on the same shared utility', () => {
    const graph = buildDependencyGraph([
      { filePath: 'src/components/Header.jsx', resolvedDependencies: ['src/utils/format.js'] },
      { filePath: 'src/components/Footer.jsx', resolvedDependencies: ['src/utils/format.js'] },
      { filePath: 'src/pages/HomePage.jsx', resolvedDependencies: ['src/components/Header.jsx'] },
      { filePath: 'src/utils/format.js', resolvedDependencies: [] },
    ]);

    const impact = analyzeFileImpact(graph, 'src/utils/format.js');
    assert.equal(impact.exists, true);
    assert.deepEqual(impact.directDependents, [
      'src/components/Footer.jsx',
      'src/components/Header.jsx',
    ]);
    assert.deepEqual(impact.transitiveDependents, [
      {
        filePath: 'src/pages/HomePage.jsx',
        depth: 2,
        via: 'src/components/Header.jsx',
      },
    ]);
    assert.equal(impact.totalAffectedCount, 3);
    assert.equal(impact.maxDepth, 2);
  });

  it('assigns shortest impact depth in diamond graphs using BFS', () => {
    // App -> Header -> utils, and App -> utils directly (App depth must be 1, not 2)
    const graph = buildDependencyGraph([
      { filePath: 'src/App.jsx', resolvedDependencies: ['src/Header.jsx', 'src/utils.js'] },
      { filePath: 'src/Header.jsx', resolvedDependencies: ['src/utils.js'] },
      { filePath: 'src/utils.js', resolvedDependencies: [] },
    ]);

    const impact = analyzeFileImpact(graph, 'src/utils.js');
    assert.deepEqual(impact.directDependents, ['src/App.jsx', 'src/Header.jsx']);
    assert.deepEqual(impact.transitiveDependents, []);
    assert.equal(impact.maxDepth, 1);
  });

  it('handles circular dependencies without infinite loops and reports cycles', () => {
    // A -> B -> C -> A, plus D -> A
    const graph = buildDependencyGraph([
      { filePath: 'src/A.js', resolvedDependencies: ['src/B.js'] },
      { filePath: 'src/B.js', resolvedDependencies: ['src/C.js'] },
      { filePath: 'src/C.js', resolvedDependencies: ['src/A.js'] },
      { filePath: 'src/D.js', resolvedDependencies: ['src/A.js'] },
    ]);

    const impact = analyzeFileImpact(graph, 'src/A.js');
    assert.deepEqual(impact.directDependents, ['src/C.js', 'src/D.js']);
    assert.deepEqual(impact.transitiveDependents, [
      { filePath: 'src/B.js', depth: 2, via: 'src/C.js' },
    ]);
    assert.equal(impact.totalAffectedCount, 3);

    const cycles = detectCircularDependencies(graph);
    assert.deepEqual(cycles, [['src/A.js', 'src/B.js', 'src/C.js', 'src/A.js']]);
  });

  it('handles self-imports safely without infinite recursion or false self-impact', () => {
    const graph = buildDependencyGraph([
      { filePath: 'src/self.js', resolvedDependencies: ['src/self.js'] },
      { filePath: 'src/consumer.js', resolvedDependencies: ['src/self.js'] },
    ]);

    assert.deepEqual(getDirectDependents(graph, 'src/self.js'), ['src/consumer.js']);
    assert.deepEqual(getTransitiveDependents(graph, 'src/self.js'), [
      { filePath: 'src/consumer.js', depth: 1, via: 'src/self.js' },
    ]);
    assert.deepEqual(detectCircularDependencies(graph), [
      ['src/self.js', 'src/self.js'],
    ]);
  });

  it('keeps disconnected files in the graph with zero dependents', () => {
    const graph = buildDependencyGraph(
      [{ filePath: 'src/App.js', resolvedDependencies: [] }],
      ['src/App.js', 'src/standalone.js']
    );

    assert.equal(graph.nodes.has('src/standalone.js'), true);
    const impact = analyzeFileImpact(graph, 'src/standalone.js');
    assert.equal(impact.exists, true);
    assert.equal(impact.totalAffectedCount, 0);
    assert.equal(impact.maxDepth, 0);
  });

  it('handles missing selected files and empty graphs safely', () => {
    const emptyGraph = buildDependencyGraph([]);
    assert.equal(emptyGraph.nodes.size, 0);
    assert.deepEqual(getDirectDependents(emptyGraph, 'src/missing.js'), []);
    assert.deepEqual(getTransitiveDependents(emptyGraph, 'src/missing.js'), []);

    const missingImpact = analyzeFileImpact(emptyGraph, 'src/missing.js');
    assert.equal(missingImpact.exists, false);
    assert.equal(missingImpact.totalAffectedCount, 0);
  });

  it('deduplicates duplicate dependency edges and ignores external/asset imports from Phase 3.2', () => {
    const graph = buildDependencyGraph([
      {
        filePath: 'src/App.jsx',
        resolvedImports: [
          { specifier: './Button', status: 'resolved', resolvedPath: 'src/Button.jsx' },
          { specifier: './Button.jsx', status: 'resolved', resolvedPath: 'src/Button.jsx' },
          { specifier: 'react', status: 'external', resolvedPath: null, packageName: 'react' },
          { specifier: './app.css', status: 'asset', resolvedPath: null, assetPath: 'src/app.css' },
          { specifier: './missing', status: 'unresolved', resolvedPath: null },
        ],
      },
    ]);

    assert.deepEqual([...graph.nodes].sort(), ['src/App.jsx', 'src/Button.jsx']);
    assert.equal(graph.nodes.has('react'), false);
    assert.equal(graph.nodes.has('src/app.css'), false);
    assert.deepEqual(getDirectDependencies(graph, 'src/App.jsx'), ['src/Button.jsx']);
    assert.deepEqual(getDirectDependents(graph, 'src/Button.jsx'), ['src/App.jsx']);

    const serialized = serializeDependencyGraph(graph);
    assert.deepEqual(serialized.stats, {
      nodeCount: 2,
      edgeCount: 1,
      cycleCount: 0,
    });
  });
});
