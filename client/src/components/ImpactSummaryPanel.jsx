import { useState } from 'react';
import {
  canExportImpactReport,
  downloadImpactReport,
} from '../utils/impactReportExporter.js';

/**
 * Displays reverse impact metrics, affected files by depth, incomplete-analysis warnings,
 * and parser/resolution diagnostics returned from POST /api/analysis.
 */
function ImpactSummaryPanel({
  selectedPath,
  analysisData,
  repository,
  loading,
  error,
  onRetry,
  onSelectFilePath,
  children,
}) {
  const [activeTab, setActiveTab] = useState('affected');

  if (!loading && !error && !analysisData) {
    return null;
  }

  const impact = analysisData?.impact;
  const diagnostics = analysisData?.diagnostics;
  const completeness = analysisData?.completeness;
  const warnings = analysisData?.warnings || [];
  const cycles = analysisData?.graph?.cycles || [];

  const diagnosticCount =
    (diagnostics?.unresolvedImports?.length || 0) +
    (diagnostics?.parseErrors?.length || 0) +
    (diagnostics?.fetchFailures?.length || 0);

  return (
    <section
      className="card impact-panel"
      aria-labelledby="impact-heading"
    >
      <div className="card-header">
        <div>
          <h2 id="impact-heading">Change Impact Analysis</h2>
          {selectedPath ? (
            <p className="impact-subtitle">
              Target file: <code>{analysisData?.targetFile || selectedPath}</code>
              {analysisData?.cached ? ' · Served from cache' : ''}
            </p>
          ) : null}
        </div>

        <div className="impact-header-actions">
          {completeness ? (
            <span
              className={`status-pill ${
                completeness.isComplete ? 'pill-success' : 'pill-warning'
              }`}
            >
              {completeness.isComplete ? 'Complete Analysis' : 'Partial Analysis'}
            </span>
          ) : null}

          {canExportImpactReport(analysisData) ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => downloadImpactReport({ analysisData, repository })}
            >
              Export JSON Report
            </button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <div className="impact-loading" role="status">
          <strong>Analyzing repository dependencies...</strong>
          <p>
            Fetching JS/TS source files, parsing AST imports with Babel, and
            calculating reverse impact for <code>{selectedPath}</code>.
          </p>
        </div>
      ) : error ? (
        <div className="status-alert status-alert-error impact-error-box" role="alert">
          <div>
            <strong>Impact analysis failed:</strong> {error}
          </div>
          {onRetry ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onRetry}
            >
              Retry Analysis
            </button>
          ) : null}
        </div>
      ) : analysisData && impact ? (
        <>
          {warnings.length > 0 ? (
            <div className="status-alert status-alert-warning" role="status">
              <strong>Analysis warnings:</strong>
              <ul className="warning-list">
                {warnings.map((warning, idx) => (
                  <li key={idx}>{warning}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="impact-metrics-grid">
            <div className="impact-metric-card">
              <span className="status-label">Total Affected Files</span>
              <span className="impact-metric-value">
                {impact.totalAffectedCount}
              </span>
            </div>
            <div className="impact-metric-card">
              <span className="status-label">Direct Dependents (Depth 1)</span>
              <span className="impact-metric-value">
                {impact.directDependents.length}
              </span>
            </div>
            <div className="impact-metric-card">
              <span className="status-label">Transitive Dependents (Depth 2+)</span>
              <span className="impact-metric-value">
                {impact.transitiveDependents.length}
              </span>
            </div>
            <div className="impact-metric-card">
              <span className="status-label">Max Impact Depth</span>
              <span className="impact-metric-value">{impact.maxDepth}</span>
              <span className="impact-metric-meta">
                {completeness.analyzedFileCount} / {completeness.totalSupportedFiles}{' '}
                files parsed
              </span>
            </div>
          </div>

          <div className="impact-tabs" role="tablist" aria-label="Impact details">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'affected'}
              className={`impact-tab ${activeTab === 'affected' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('affected')}
            >
              Affected Files ({impact.totalAffectedCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'graph'}
              className={`impact-tab ${activeTab === 'graph' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('graph')}
            >
              Dependency Graph ({analysisData.graph?.stats?.nodeCount ?? 0} nodes)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'diagnostics'}
              className={`impact-tab ${activeTab === 'diagnostics' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('diagnostics')}
            >
              Diagnostics ({diagnosticCount})
            </button>
          </div>

          {activeTab === 'affected' ? (
            <div className="impact-tab-body">
              <div className="impact-columns">
                <div className="impact-section">
                  <h3>Direct Dependents (Depth 1)</h3>
                  {impact.directDependents.length === 0 ? (
                    <p className="empty-inline">
                      No files directly import <code>{impact.targetFile}</code>.
                    </p>
                  ) : (
                    <ul className="impact-file-list">
                      {impact.directDependents.map((filePath) => (
                        <li key={filePath} className="impact-file-row">
                          <button
                            type="button"
                            className="impact-file-link"
                            onClick={() => onSelectFilePath(filePath)}
                          >
                            <code>{filePath}</code>
                          </button>
                          <span className="depth-badge depth-1">Depth 1</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="impact-section">
                  <h3>Transitive Dependents (Depth 2+)</h3>
                  {impact.transitiveDependents.length === 0 ? (
                    <p className="empty-inline">
                      No indirect (transitive) dependents found.
                    </p>
                  ) : (
                    <ul className="impact-file-list">
                      {impact.transitiveDependents.map((item) => (
                        <li key={item.filePath} className="impact-file-row">
                          <div className="impact-file-main">
                            <button
                              type="button"
                              className="impact-file-link"
                              onClick={() => onSelectFilePath(item.filePath)}
                            >
                              <code>{item.filePath}</code>
                            </button>
                            <span className="impact-via">
                              via <code>{item.via}</code>
                            </span>
                          </div>
                          <span className="depth-badge depth-transitive">
                            Depth {item.depth}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="impact-section impact-upstream">
                <h3>Direct Imports of This File ({impact.directDependencies.length})</h3>
                {impact.directDependencies.length === 0 ? (
                  <p className="empty-inline">
                    This file has no resolved internal JS/TS imports.
                  </p>
                ) : (
                  <div className="chip-list">
                    {impact.directDependencies.map((depPath) => (
                      <button
                        key={depPath}
                        type="button"
                        className="dep-chip"
                        onClick={() => onSelectFilePath(depPath)}
                      >
                        <code>{depPath}</code>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {activeTab === 'graph' ? (
            <div className="impact-tab-body">{children}</div>
          ) : null}

          {activeTab === 'diagnostics' ? (
            <div className="impact-tab-body diagnostics-grid">
              <div className="impact-section">
                <h3>
                  Unresolved Imports ({diagnostics?.unresolvedImports?.length || 0})
                </h3>
                {!diagnostics?.unresolvedImports?.length ? (
                  <p className="empty-inline">No unresolved relative imports.</p>
                ) : (
                  <ul className="diag-list">
                    {diagnostics.unresolvedImports.map((item, idx) => (
                      <li key={`${item.filePath}-${item.specifier}-${idx}`}>
                        <code>{item.filePath}</code>
                        {item.line ? `:${item.line}` : ''} →{' '}
                        <code>{item.specifier}</code>{' '}
                        <span className="diag-reason">({item.reason})</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="impact-section">
                <h3>Parse Errors ({diagnostics?.parseErrors?.length || 0})</h3>
                {!diagnostics?.parseErrors?.length ? (
                  <p className="empty-inline">All analyzed files parsed cleanly.</p>
                ) : (
                  <ul className="diag-list">
                    {diagnostics.parseErrors.map((item) => (
                      <li key={item.filePath}>
                        <code>{item.filePath}</code>:{' '}
                        {item.errors?.[0]?.message || 'Syntax error'}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="impact-section">
                <h3>
                  Fetch Failures ({diagnostics?.fetchFailures?.length || 0}) &amp;
                  Skipped ({diagnostics?.skippedFiles?.length || 0})
                </h3>
                {!diagnostics?.fetchFailures?.length &&
                !diagnostics?.skippedFiles?.length ? (
                  <p className="empty-inline">
                    No files failed to fetch or were skipped.
                  </p>
                ) : (
                  <ul className="diag-list">
                    {(diagnostics?.fetchFailures || []).map((item) => (
                      <li key={`fail-${item.filePath}`}>
                        <code>{item.filePath}</code> — {item.message}
                      </li>
                    ))}
                    {(diagnostics?.skippedFiles || []).map((item) => (
                      <li key={`skip-${item.filePath}`}>
                        <code>{item.filePath}</code>{' '}
                        <span className="diag-reason">({item.reason})</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="impact-section">
                <h3>Circular Dependencies ({cycles.length})</h3>
                {cycles.length === 0 ? (
                  <p className="empty-inline">No circular dependencies detected.</p>
                ) : (
                  <ul className="diag-list">
                    {cycles.map((cycle, idx) => (
                      <li key={idx}>
                        <code>{cycle.join(' → ')}</code>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

export default ImpactSummaryPanel;
