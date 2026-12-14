import { useState } from 'react';
import {
  canExportImpactReport,
  downloadImpactReport,
} from '../utils/impactReportExporter.js';
import {
  BookmarkIcon,
  ChevronDownIcon,
  DownloadIcon,
  RefreshIcon,
} from './Icons.jsx';

/**
 * Primary Impact Analysis workspace displaying the selected repository & file,
 * 4 KPI summary cards, prominent Export JSON Report and Save Report buttons,
 * the main dependency graph visualization, affected-files breakdown, and diagnostics.
 */
function ImpactSummaryPanel({
  selectedPath,
  analysisData,
  repository,
  loading,
  error,
  onRetry,
  onSaveReport,
  saveLoading,
  saveError,
  savedReportId,
  onSelectFilePath,
  children,
}) {
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);

  if (!loading && !error && !analysisData) {
    return null;
  }

  const impact = analysisData?.impact;
  const diagnostics = analysisData?.diagnostics;
  const completeness = analysisData?.completeness;
  const warnings = analysisData?.warnings || [];
  const cycles = analysisData?.graph?.cycles || [];
  const activeRepo = repository || analysisData?.repository;
  const activeBranch =
    analysisData?.branch || activeRepo?.defaultBranch || 'main';
  const effectiveSavedId = savedReportId || analysisData?.savedReportId || null;
  const isLoadedFromDb = Boolean(analysisData?.savedReportId);

  const unresolvedCount = diagnostics?.unresolvedImports?.length || 0;
  const parseErrorCount = diagnostics?.parseErrors?.length || 0;
  const skippedAndFailedCount =
    (diagnostics?.fetchFailures?.length || 0) +
    (diagnostics?.skippedFiles?.length || 0);
  const totalDiagnosticItems =
    unresolvedCount +
    parseErrorCount +
    skippedAndFailedCount +
    cycles.length +
    warnings.length;

  return (
    <section className="impact-workspace" aria-labelledby="impact-heading">
      <div className="card impact-header-card">
        <div className="impact-header-top">
          <div>
            <div className="impact-title-row">
              <h2 id="impact-heading">Impact Analysis</h2>
              {completeness ? (
                <span
                  className={`status-pill ${
                    completeness.isComplete ? 'pill-success' : 'pill-warning'
                  }`}
                >
                  {completeness.isComplete ? 'Complete Analysis' : 'Partial Analysis'}
                </span>
              ) : null}
              {analysisData?.cached ? (
                <span className="tag">Cached Snapshot</span>
              ) : null}
              {isLoadedFromDb ? (
                <span className="tag tag-saved">
                  Saved in MongoDB
                  {analysisData?.savedAt
                    ? ` · ${new Date(analysisData.savedAt).toLocaleString()}`
                    : ''}
                </span>
              ) : null}
            </div>

            <div className="impact-context-row">
              {activeRepo ? (
                <span className="impact-context-item">
                  Repository: <strong>{activeRepo.fullName}</strong> (
                  <code>{activeBranch}</code>)
                </span>
              ) : null}
              {selectedPath ? (
                <span className="impact-context-item">
                  Source file:{' '}
                  <code className="impact-target-code">
                    {analysisData?.targetFile || selectedPath}
                  </code>
                </span>
              ) : null}
            </div>
          </div>

          <div className="impact-header-actions">
            {onRetry && !loading && !isLoadedFromDb ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onRetry}
                title="Re-run impact analysis"
              >
                <RefreshIcon className="icon-svg icon-xs" />
                <span>Re-run</span>
              </button>
            ) : null}

            {canExportImpactReport(analysisData) && onSaveReport && !isLoadedFromDb ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onSaveReport}
                disabled={saveLoading || Boolean(effectiveSavedId)}
              >
                <BookmarkIcon className="icon-svg icon-xs" />
                <span>
                  {saveLoading
                    ? 'Saving...'
                    : effectiveSavedId
                      ? 'Saved to MongoDB'
                      : 'Save Report'}
                </span>
              </button>
            ) : null}

            {canExportImpactReport(analysisData) ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  downloadImpactReport({ analysisData, repository: activeRepo })
                }
              >
                <DownloadIcon className="icon-svg icon-xs" />
                <span>Export JSON Report</span>
              </button>
            ) : null}
          </div>
        </div>

        {saveError ? (
          <div className="status-alert status-alert-error compact-alert" role="alert">
            <strong>Could not save report:</strong> {saveError}
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="card impact-loading" role="status">
          <strong>Analyzing repository dependencies...</strong>
          <p>
            Fetching JS/TS source files, parsing AST imports with Babel, and
            computing reverse impact for <code>{selectedPath}</code>.
          </p>
        </div>
      ) : error ? (
        <div className="card">
          <div
            className="status-alert status-alert-error impact-error-box"
            role="alert"
          >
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
        </div>
      ) : analysisData && impact ? (
        <>
          {warnings.length > 0 ? (
            <div className="status-alert status-alert-warning impact-warning-banner" role="status">
              <strong>
                {completeness?.isComplete
                  ? 'Analysis notices:'
                  : 'Incomplete analysis warning:'}
              </strong>
              <ul className="warning-list">
                {warnings.map((warning, idx) => (
                  <li key={idx}>{warning}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="impact-metrics-grid">
            <div className="card impact-metric-card">
              <span className="status-label">Total Affected Files</span>
              <span className="impact-metric-value">
                {impact.totalAffectedCount}
              </span>
              <span className="impact-metric-meta">
                Downstream dependents impacted
              </span>
            </div>

            <div className="card impact-metric-card">
              <span className="status-label">Direct Dependents</span>
              <span className="impact-metric-value">
                {impact.directDependents.length}
              </span>
              <span className="impact-metric-meta">Depth 1 direct importers</span>
            </div>

            <div className="card impact-metric-card">
              <span className="status-label">Transitive Dependents</span>
              <span className="impact-metric-value">
                {impact.transitiveDependents.length}
              </span>
              <span className="impact-metric-meta">Depth 2+ indirect chain</span>
            </div>

            <div className="card impact-metric-card">
              <span className="status-label">Max Impact Depth</span>
              <span className="impact-metric-value">{impact.maxDepth}</span>
              <span className="impact-metric-meta">
                {completeness.analyzedFileCount} / {completeness.totalSupportedFiles}{' '}
                files analyzed
              </span>
            </div>
          </div>

          <section className="card graph-hero-card" aria-label="Dependency Graph Visualization">
            <div className="card-header">
              <div>
                <h3>Dependency &amp; Impact Graph</h3>
                <p className="graph-card-sub">
                  Visualizes upstream imports and downstream blast radius around{' '}
                  <code>{impact.targetFile}</code>
                </p>
              </div>
              <span className="tag">
                {analysisData.graph?.stats?.nodeCount ?? 0} nodes ·{' '}
                {analysisData.graph?.stats?.edgeCount ?? 0} edges
              </span>
            </div>
            {children}
          </section>

          <section className="card affected-card" aria-label="Affected Files Breakdown">
            <div className="card-header">
              <h3>Affected Files Breakdown</h3>
              <span className="tag">{impact.totalAffectedCount} total</span>
            </div>

            <div className="impact-columns">
              <div className="impact-section">
                <h4>Direct Dependents (Depth 1)</h4>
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
                <h4>Transitive Dependents (Depth 2+)</h4>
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
              <h4>
                Direct Imports of Target File ({impact.directDependencies.length})
              </h4>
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
          </section>

          <section className="card diagnostics-accordion" aria-label="Analysis Diagnostics">
            <button
              type="button"
              className="diagnostics-toggle"
              onClick={() => setDiagnosticsOpen((prev) => !prev)}
              aria-expanded={diagnosticsOpen}
            >
              <div className="diagnostics-toggle-left">
                <h3>Diagnostics &amp; Quality Signals</h3>
                <div className="diagnostics-summary-pills">
                  <span className="tag">{unresolvedCount} unresolved</span>
                  <span className="tag">{parseErrorCount} parse errors</span>
                  <span className="tag">{cycles.length} cycles</span>
                  <span className="tag">{skippedAndFailedCount} skipped/failed</span>
                  {warnings.length > 0 ? (
                    <span className="tag tag-warn">
                      {warnings.length} warnings
                    </span>
                  ) : null}
                </div>
              </div>
              <span
                className={`diagnostics-chevron ${
                  diagnosticsOpen ? 'is-open' : ''
                }`}
              >
                <ChevronDownIcon className="icon-svg icon-sm" />
              </span>
            </button>

            {diagnosticsOpen ? (
              <div className="diagnostics-body">
                {totalDiagnosticItems === 0 ? (
                  <p className="empty-inline">
                    Clean run — no unresolved imports, syntax errors, circular
                    dependencies, skipped files, or warnings.
                  </p>
                ) : null}

                <div className="diagnostics-grid">
                  <div className="impact-section">
                    <h4>Unresolved Imports ({unresolvedCount})</h4>
                    {unresolvedCount === 0 ? (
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
                    <h4>Parse Errors ({parseErrorCount})</h4>
                    {parseErrorCount === 0 ? (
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
                    <h4>Circular Dependencies ({cycles.length})</h4>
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

                  <div className="impact-section">
                    <h4>
                      Skipped Files &amp; Fetch Failures ({skippedAndFailedCount})
                    </h4>
                    {skippedAndFailedCount === 0 ? (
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
                </div>

                {warnings.length > 0 ? (
                  <div className="impact-section diagnostics-warnings-box">
                    <h4>Warnings ({warnings.length})</h4>
                    <ul className="diag-list">
                      {warnings.map((warning, idx) => (
                        <li key={idx}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        </>
      ) : null}
    </section>
  );
}

export default ImpactSummaryPanel;
