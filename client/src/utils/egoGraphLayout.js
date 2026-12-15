const NODE_WIDTH = 220;
const NODE_HEIGHT = 44;
const COLUMN_GAP = 70;
const ROW_GAP = 14;
const PADDING_X = 24;
const HEADER_HEIGHT = 46;
const PADDING_BOTTOM = 24;
const MAX_NODES_PER_COLUMN = 10;
const MAX_LABEL_CHARS = 26;

const truncateMiddle = (text, maxLength = MAX_LABEL_CHARS) => {
  if (text.length <= maxLength) {
    return text;
  }

  const suffixLength = Math.min(10, Math.floor((maxLength - 1) / 2));
  const prefixLength = maxLength - 1 - suffixLength;
  return `${text.slice(0, prefixLength)}…${text.slice(-suffixLength)}`;
};

/**
 * Formats a repository-relative path to fit comfortably inside a graph node
 * while prioritizing the filename and falling back to middle truncation.
 */
export const getShortLabel = (filePath) => {
  if (!filePath) {
    return '';
  }

  const parts = filePath.split('/');
  const candidate =
    parts.length <= 2 ? filePath : `…/${parts.slice(-2).join('/')}`;

  if (candidate.length <= MAX_LABEL_CHARS) {
    return candidate;
  }

  const fileName = parts[parts.length - 1];
  const prefixedFileName = parts.length > 1 ? `…/${fileName}` : fileName;

  if (prefixedFileName.length <= MAX_LABEL_CHARS) {
    return prefixedFileName;
  }

  return truncateMiddle(prefixedFileName, MAX_LABEL_CHARS);
};

/**
 * Computes a deterministic left-to-right layered SVG layout around the selected file:
 * [Upstream Imports] -> [Selected File] -> [Direct Dependents (Depth 1)] -> [Transitive (Depth 2+)]
 */
export const buildEgoGraphLayout = (impact) => {
  if (!impact || !impact.targetFile) {
    return {
      width: 600,
      height: 200,
      columns: [],
      nodes: [],
      edges: [],
      hasHiddenNodes: false,
    };
  }

  const rawColumns = [];

  if (impact.directDependencies?.length > 0) {
    rawColumns.push({
      key: 'upstream',
      title: `Imports (${impact.directDependencies.length})`,
      role: 'upstream',
      items: impact.directDependencies.map((filePath) => ({
        filePath,
        role: 'upstream',
        depth: -1,
      })),
    });
  }

  rawColumns.push({
    key: 'target',
    title: 'Selected File',
    role: 'target',
    items: [
      {
        filePath: impact.targetFile,
        role: 'target',
        depth: 0,
      },
    ],
  });

  if (impact.directDependents?.length > 0) {
    rawColumns.push({
      key: 'depth-1',
      title: `Direct · Depth 1 (${impact.directDependents.length})`,
      role: 'direct',
      items: impact.directDependents.map((filePath) => ({
        filePath,
        role: 'direct',
        depth: 1,
        via: impact.targetFile,
      })),
    });
  }

  const depthGroups = new Map();
  for (const item of impact.transitiveDependents || []) {
    const bucketDepth = item.depth >= 4 ? 4 : item.depth;
    if (!depthGroups.has(bucketDepth)) {
      depthGroups.set(bucketDepth, []);
    }
    depthGroups.get(bucketDepth).push(item);
  }

  for (const depth of [...depthGroups.keys()].sort((a, b) => a - b)) {
    const group = depthGroups.get(depth);
    rawColumns.push({
      key: `depth-${depth}`,
      title: `${depth === 4 ? 'Depth 4+' : `Depth ${depth}`} (${group.length})`,
      role: 'transitive',
      items: group.map((item) => ({
        filePath: item.filePath,
        role: 'transitive',
        depth: item.depth,
        via: item.via,
      })),
    });
  }

  let hasHiddenNodes = false;
  const maxVisibleRows = Math.max(
    1,
    ...rawColumns.map((col) => Math.min(col.items.length, MAX_NODES_PER_COLUMN))
  );
  const contentHeight =
    maxVisibleRows * NODE_HEIGHT + Math.max(0, maxVisibleRows - 1) * ROW_GAP;
  const totalHeight = HEADER_HEIGHT + contentHeight + PADDING_BOTTOM;
  const totalWidth =
    PADDING_X * 2 +
    rawColumns.length * NODE_WIDTH +
    Math.max(0, rawColumns.length - 1) * COLUMN_GAP;

  const nodes = [];
  const nodeByPath = new Map();
  const columns = [];

  rawColumns.forEach((col, colIndex) => {
    const visibleItems = col.items.slice(0, MAX_NODES_PER_COLUMN);
    const hiddenCount = col.items.length - visibleItems.length;
    if (hiddenCount > 0) {
      hasHiddenNodes = true;
    }

    const colHeight =
      visibleItems.length * NODE_HEIGHT +
      Math.max(0, visibleItems.length - 1) * ROW_GAP;
    const startY = HEADER_HEIGHT + (contentHeight - colHeight) / 2;
    const x = PADDING_X + colIndex * (NODE_WIDTH + COLUMN_GAP);

    columns.push({
      key: col.key,
      title: col.title,
      x,
      width: NODE_WIDTH,
      hiddenCount,
    });

    visibleItems.forEach((item, rowIndex) => {
      const y = startY + rowIndex * (NODE_HEIGHT + ROW_GAP);
      const node = {
        ...item,
        label: getShortLabel(item.filePath),
        x,
        y,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      };
      nodes.push(node);
      if (!nodeByPath.has(item.filePath)) {
        nodeByPath.set(item.filePath, node);
      }
    });
  });

  const edges = [];
  const targetNode = nodeByPath.get(impact.targetFile);

  if (targetNode) {
    for (const node of nodes) {
      if (node.role === 'upstream') {
        edges.push({
          id: `${node.filePath}->${targetNode.filePath}`,
          from: node,
          to: targetNode,
          kind: 'upstream',
        });
      } else if (node.role === 'direct' || node.role === 'transitive') {
        const sourceNode = nodeByPath.get(node.via) || targetNode;
        edges.push({
          id: `${sourceNode.filePath}->${node.filePath}`,
          from: sourceNode,
          to: node,
          kind: 'impact',
        });
      }
    }
  }

  return {
    width: totalWidth,
    height: totalHeight,
    columns,
    nodes,
    edges,
    hasHiddenNodes,
  };
};
