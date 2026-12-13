const normalizeRepoPath = (filePath) => {
  if (typeof filePath !== 'string') return '';
  return filePath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
};

/**
 * Ensures a repository file path exists as an internal node in both
 * forward (dependencies) and reverse (dependents) adjacency maps.
 */
const ensureGraphNode = (nodes, dependencies, dependents, filePath) => {
  if (!filePath) return;
  nodes.add(filePath);
  if (!dependencies.has(filePath)) {
    dependencies.set(filePath, new Set());
  }
  if (!dependents.has(filePath)) {
    dependents.set(filePath, new Set());
  }
};

/**
 * Extracts resolved internal repository dependency paths from a Phase 3.2 file entry.
 * Never includes external packages, static assets, or unresolved specifiers.
 */
const extractInternalTargets = (entry) => {
  if (!entry || typeof entry !== 'object') return [];

  if (Array.isArray(entry.resolvedDependencies)) {
    return entry.resolvedDependencies.map(normalizeRepoPath).filter(Boolean);
  }

  if (Array.isArray(entry.resolvedImports)) {
    return entry.resolvedImports
      .filter((imp) => imp?.status === 'resolved' && imp.resolvedPath)
      .map((imp) => normalizeRepoPath(imp.resolvedPath))
      .filter(Boolean);
  }

  return [];
};

/**
 * Builds a directed dependency graph from Phase 3.2 resolved file entries.
 * Edge direction: importer -> dependency (forward) and dependency -> importer (reverse).
 * Pure function: no Express, MongoDB, or GitHub I/O.
 */
export const buildDependencyGraph = (resolvedFiles = [], knownFiles = []) => {
  const nodes = new Set();
  const dependencies = new Map();
  const dependents = new Map();
  const selfImports = new Set();

  for (const known of knownFiles) {
    const rawPath = typeof known === 'string' ? known : known?.path;
    const normalized = normalizeRepoPath(rawPath);
    if (normalized) {
      ensureGraphNode(nodes, dependencies, dependents, normalized);
    }
  }

  for (const entry of resolvedFiles) {
    const fromPath = normalizeRepoPath(entry?.filePath);
    if (!fromPath) continue;

    ensureGraphNode(nodes, dependencies, dependents, fromPath);

    for (const targetPath of extractInternalTargets(entry)) {
      ensureGraphNode(nodes, dependencies, dependents, targetPath);

      if (fromPath === targetPath) {
        selfImports.add(fromPath);
        continue;
      }

      dependencies.get(fromPath).add(targetPath);
      dependents.get(targetPath).add(fromPath);
    }
  }

  return {
    nodes,
    dependencies,
    dependents,
    selfImports,
  };
};

/**
 * Returns sorted direct forward dependencies of a file (files it imports).
 */
export const getDirectDependencies = (graph, targetFilePath) => {
  const target = normalizeRepoPath(targetFilePath);
  if (!graph?.nodes?.has(target)) {
    return [];
  }

  return [...(graph.dependencies.get(target) || [])].sort((a, b) =>
    a.localeCompare(b)
  );
};

/**
 * Returns sorted direct reverse dependents of a file (files that directly import it, depth 1).
 */
export const getDirectDependents = (graph, targetFilePath) => {
  const target = normalizeRepoPath(targetFilePath);
  if (!graph?.nodes?.has(target)) {
    return [];
  }

  return [...(graph.dependents.get(target) || [])]
    .filter((dep) => dep !== target)
    .sort((a, b) => a.localeCompare(b));
};

/**
 * Finds all affected dependents (direct and transitive) of a selected file using BFS.
 * BFS guarantees each affected file is assigned its shortest impact distance (depth).
 * Uses a visited set to terminate safely when circular dependencies exist.
 */
export const getTransitiveDependents = (graph, targetFilePath) => {
  const target = normalizeRepoPath(targetFilePath);
  if (!graph?.nodes?.has(target)) {
    return [];
  }

  const visited = new Set([target]);
  const queue = [{ filePath: target, depth: 0 }];
  const affected = [];
  let head = 0;

  while (head < queue.length) {
    const { filePath: current, depth } = queue[head];
    head += 1;

    const directImporters = [...(graph.dependents.get(current) || [])].sort(
      (a, b) => a.localeCompare(b)
    );

    for (const importer of directImporters) {
      if (visited.has(importer)) {
        continue;
      }

      visited.add(importer);
      const nextDepth = depth + 1;
      affected.push({
        filePath: importer,
        depth: nextDepth,
        via: current,
      });
      queue.push({ filePath: importer, depth: nextDepth });
    }
  }

  affected.sort(
    (a, b) => a.depth - b.depth || a.filePath.localeCompare(b.filePath)
  );

  return affected;
};

/**
 * Computes full impact analysis for a selected file, separating direct (depth 1)
 * and transitive (depth >= 2) dependents and handling missing files safely.
 */
export const analyzeFileImpact = (graph, targetFilePath) => {
  const target = normalizeRepoPath(targetFilePath);
  const exists = Boolean(graph?.nodes?.has(target));

  if (!exists) {
    return {
      targetFile: target,
      exists: false,
      directDependencies: [],
      directDependents: [],
      transitiveDependents: [],
      affectedFiles: [],
      totalAffectedCount: 0,
      maxDepth: 0,
    };
  }

  const directDependencies = getDirectDependencies(graph, target);
  const affectedFiles = getTransitiveDependents(graph, target);
  const directDependents = affectedFiles
    .filter((item) => item.depth === 1)
    .map((item) => item.filePath);
  const transitiveDependents = affectedFiles.filter((item) => item.depth >= 2);
  const maxDepth =
    affectedFiles.length > 0
      ? affectedFiles[affectedFiles.length - 1].depth
      : 0;

  return {
    targetFile: target,
    exists: true,
    directDependencies,
    directDependents,
    transitiveDependents,
    affectedFiles,
    totalAffectedCount: affectedFiles.length,
    maxDepth,
  };
};

/**
 * Detects circular dependencies in the directed graph using 3-color DFS
 * (0 = unvisited, 1 = on active stack, 2 = completed).
 */
export const detectCircularDependencies = (graph, maxCycles = 50) => {
  if (!graph?.nodes) return [];

  const state = new Map();
  const stack = [];
  const cycles = [];
  const seenSignatures = new Set();

  for (const selfFile of [...(graph.selfImports || [])].sort((a, b) =>
    a.localeCompare(b)
  )) {
    cycles.push([selfFile, selfFile]);
    seenSignatures.add(`${selfFile}->${selfFile}`);
  }

  const normalizeCycleSignature = (cycleNodes) => {
    const core = cycleNodes.slice(0, -1);
    let minIndex = 0;
    for (let i = 1; i < core.length; i += 1) {
      if (core[i].localeCompare(core[minIndex]) < 0) {
        minIndex = i;
      }
    }
    const rotated = [...core.slice(minIndex), ...core.slice(0, minIndex)];
    return rotated.join('->');
  };

  const dfs = (node) => {
    if (cycles.length >= maxCycles) return;
    state.set(node, 1);
    stack.push(node);

    const neighbors = [...(graph.dependencies.get(node) || [])].sort((a, b) =>
      a.localeCompare(b)
    );

    for (const neighbor of neighbors) {
      if (cycles.length >= maxCycles) break;

      const neighborState = state.get(neighbor) || 0;
      if (neighborState === 1) {
        const startIdx = stack.indexOf(neighbor);
        if (startIdx !== -1) {
          const cycle = [...stack.slice(startIdx), neighbor];
          const signature = normalizeCycleSignature(cycle);
          if (!seenSignatures.has(signature)) {
            seenSignatures.add(signature);
            cycles.push(cycle);
          }
        }
      } else if (neighborState === 0) {
        dfs(neighbor);
      }
    }

    stack.pop();
    state.set(node, 2);
  };

  const sortedNodes = [...graph.nodes].sort((a, b) => a.localeCompare(b));
  for (const node of sortedNodes) {
    if ((state.get(node) || 0) === 0) {
      dfs(node);
    }
  }

  return cycles;
};

/**
 * Converts Map/Set graph structures into plain JSON-serializable objects and arrays.
 */
export const serializeDependencyGraph = (graph) => {
  const nodes = [...(graph?.nodes || [])].sort((a, b) => a.localeCompare(b));
  const forward = {};
  const reverse = {};
  const edges = [];

  for (const node of nodes) {
    const deps = getDirectDependencies(graph, node);
    const rev = getDirectDependents(graph, node);
    forward[node] = deps;
    reverse[node] = rev;

    for (const dep of deps) {
      edges.push({ from: node, to: dep });
    }
  }

  const cycles = detectCircularDependencies(graph);

  return {
    nodes,
    edges,
    forward,
    reverse,
    cycles,
    stats: {
      nodeCount: nodes.length,
      edgeCount: edges.length,
      cycleCount: cycles.length,
    },
  };
};
