import { useId, useMemo } from 'react';
import { buildEgoGraphLayout } from '../utils/egoGraphLayout.js';

/**
 * Interactive layered SVG visualization showing the selected file, its direct
 * upstream imports, and its downstream direct/transitive dependents.
 */
function DependencyGraphView({ impact, graph, onSelectFilePath }) {
  const layout = useMemo(() => buildEgoGraphLayout(impact), [impact]);
  const clipIdPrefix = useId().replace(/:/g, '');

  if (!impact?.targetFile) {
    return null;
  }

  const targetCycles = (graph?.cycles || []).filter((cycle) =>
    cycle.includes(impact.targetFile)
  );

  const hasConnections =
    (impact.directDependencies?.length || 0) > 0 ||
    (impact.totalAffectedCount || 0) > 0;

  return (
    <div className="graph-view-wrap">
      <div className="graph-legend">
        <span className="legend-item">
          <span className="legend-swatch swatch-upstream" /> Upstream Import
        </span>
        <span className="legend-item">
          <span className="legend-swatch swatch-target" /> Selected Source File
        </span>
        <span className="legend-item">
          <span className="legend-swatch swatch-direct" /> Direct Dependent (Depth 1)
        </span>
        <span className="legend-item">
          <span className="legend-swatch swatch-transitive" /> Transitive Dependent
          (Depth 2+)
        </span>
        <span className="graph-hint">
          Click any node to inspect its source in Repository Explorer
        </span>
      </div>

      {targetCycles.length > 0 ? (
        <div className="status-alert status-alert-warning graph-cycle-note" role="status">
          <strong>Circular dependency detected:</strong>{' '}
          <code>{targetCycles[0].join(' → ')}</code>
        </div>
      ) : null}

      {!hasConnections ? (
        <div className="empty-box">
          <code>{impact.targetFile}</code> is isolated — it has no internal
          JS/TS imports and no files in the analyzed repository depend on it.
        </div>
      ) : (
        <div className="graph-svg-scroll">
          <svg
            className="dependency-svg"
            width={layout.width}
            height={layout.height}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            role="img"
            aria-label={`Dependency graph around ${impact.targetFile}`}
          >
            <defs>
              <marker
                id="arrow-upstream"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
              </marker>
              <marker
                id="arrow-direct"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563eb" />
              </marker>
              <marker
                id="arrow-transitive"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#d97706" />
              </marker>
              {layout.nodes.map((node, index) => (
                <clipPath
                  key={`clip-${node.role}-${node.filePath}`}
                  id={`${clipIdPrefix}-node-clip-${index}`}
                >
                  <rect
                    x={node.x + 8}
                    y={node.y + 2}
                    width={node.width - 16}
                    height={node.height - 4}
                  />
                </clipPath>
              ))}
            </defs>

            {layout.columns.map((col) => (
              <g key={col.key}>
                <text
                  x={col.x + col.width / 2}
                  y={24}
                  textAnchor="middle"
                  className="svg-column-title"
                >
                  {col.title}
                </text>
                {col.hiddenCount > 0 ? (
                  <text
                    x={col.x + col.width / 2}
                    y={layout.height - 8}
                    textAnchor="middle"
                    className="svg-column-more"
                  >
                    +{col.hiddenCount} more in Affected Files list
                  </text>
                ) : null}
              </g>
            ))}

            {layout.edges.map((edge) => {
              const x1 = edge.from.x + edge.from.width;
              const y1 = edge.from.y + edge.from.height / 2;
              const x2 = edge.to.x;
              const y2 = edge.to.y + edge.to.height / 2;
              const dx = (x2 - x1) * 0.5;
              const pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

              const isTransitive = edge.to.role === 'transitive';
              const edgeKindClass =
                edge.kind === 'upstream'
                  ? 'svg-edge-upstream'
                  : isTransitive
                    ? 'svg-edge-transitive'
                    : 'svg-edge-direct';
              const markerId =
                edge.kind === 'upstream'
                  ? 'url(#arrow-upstream)'
                  : isTransitive
                    ? 'url(#arrow-transitive)'
                    : 'url(#arrow-direct)';

              return (
                <path
                  key={edge.id}
                  d={pathD}
                  fill="none"
                  className={`svg-edge ${edgeKindClass}`}
                  markerEnd={markerId}
                />
              );
            })}

            {layout.nodes.map((node, index) => (
              <g
                key={`${node.role}-${node.filePath}`}
                className={`svg-node svg-node-${node.role}`}
                onClick={() => onSelectFilePath(node.filePath)}
                role="button"
                tabIndex={0}
                aria-label={node.filePath}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectFilePath(node.filePath);
                  }
                }}
              >
                <title>{node.filePath}</title>
                {node.role === 'target' ? (
                  <rect
                    x={node.x - 3}
                    y={node.y - 3}
                    width={node.width + 6}
                    height={node.height + 6}
                    rx="10"
                    ry="10"
                    className="svg-target-halo"
                  />
                ) : null}
                <rect
                  x={node.x}
                  y={node.y}
                  width={node.width}
                  height={node.height}
                  rx="8"
                  ry="8"
                />
                <text
                  x={node.x + node.width / 2}
                  y={node.y + node.height / 2 + 4}
                  textAnchor="middle"
                  clipPath={`url(#${clipIdPrefix}-node-clip-${index})`}
                >
                  {node.label}
                </text>
              </g>
            ))}
          </svg>
        </div>
      )}
    </div>
  );
}

export default DependencyGraphView;
