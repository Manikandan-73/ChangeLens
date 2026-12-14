import {
  canExportImpactReport,
  downloadImpactReport,
} from '../utils/impactReportExporter.js';
import { DownloadIcon, ImpactGraphIcon } from './Icons.jsx';

const LANGUAGE_LABELS = {
  '.js': 'JavaScript',
  '.jsx': 'React JSX',
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript JSX',
};

const formatFileSize = (bytes) => {
  if (typeof bytes !== 'number') return '—';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
};

/**
 * Right-hand IDE inspector panel displaying contextual details and actions
 * for the selected file inside Repository Explorer.
 */
function FileInspectorSidebar({
  repository,
  selectedPath,
  selectedEntry,
  fileData,
  analysisData,
  analysisLoading,
  onAnalyzeImpact,
  onOpenImpactView,
}) {
  const ext =
    selectedEntry?.extension ||
    (selectedPath ? `.${selectedPath.split('.').pop().toLowerCase()}` : '');
  const language = LANGUAGE_LABELS[ext] || 'Source File';
  const folder =
    selectedPath && selectedPath.includes('/')
      ? selectedPath.slice(0, selectedPath.lastIndexOf('/'))
      : 'Repository Root';
  const fileSize = fileData?.size ?? selectedEntry?.size;
  const lineCount =
    fileData?.content !== undefined && fileData?.content !== null
      ? fileData.content.split(/\r?\n/).length
      : null;

  const hasCurrentAnalysis =
    analysisData?.impact && analysisData?.targetFile === selectedPath;

  return (
    <aside
      className="ide-panel inspector-panel"
      aria-labelledby="inspector-heading"
    >
      <div className="panel-header-bar">
        <h3 id="inspector-heading">File Inspector</h3>
        {ext ? (
          <span className={`ext-badge ext-${ext.replace('.', '')}`}>
            {ext.replace('.', '').toUpperCase()}
          </span>
        ) : null}
      </div>

      {!selectedPath ? (
        <div className="inspector-empty">
          <p className="inspector-empty-title">No file selected</p>
          <p className="inspector-empty-copy">
            Select any JavaScript or TypeScript file from the explorer to inspect
            metadata and run change impact analysis.
          </p>
        </div>
      ) : (
        <div className="inspector-body">
          <div className="inspector-section">
            <span className="inspector-section-title">Selected File</span>
            <code className="inspector-path" title={selectedPath}>
              {selectedPath}
            </code>

            <dl className="inspector-meta-list">
              <div className="inspector-meta-row">
                <dt>Language</dt>
                <dd>{language}</dd>
              </div>
              <div className="inspector-meta-row">
                <dt>Directory</dt>
                <dd title={folder}>{folder}</dd>
              </div>
              <div className="inspector-meta-row">
                <dt>Size</dt>
                <dd>{formatFileSize(fileSize)}</dd>
              </div>
              {lineCount !== null ? (
                <div className="inspector-meta-row">
                  <dt>Lines</dt>
                  <dd>{lineCount.toLocaleString()}</dd>
                </div>
              ) : null}
              {selectedEntry?.sha ? (
                <div className="inspector-meta-row">
                  <dt>Git Blob</dt>
                  <dd>
                    <code>{selectedEntry.sha.slice(0, 8)}</code>
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>

          <div className="inspector-section">
            <span className="inspector-section-title">Impact Actions</span>
            <div className="inspector-actions">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => onAnalyzeImpact(selectedPath)}
                disabled={analysisLoading}
              >
                <ImpactGraphIcon className="icon-svg icon-sm" />
                <span>
                  {analysisLoading ? 'Analyzing Impact...' : 'Analyze Impact'}
                </span>
              </button>

              {hasCurrentAnalysis ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={onOpenImpactView}
                >
                  Open Full Impact View
                </button>
              ) : null}

              {hasCurrentAnalysis && canExportImpactReport(analysisData) ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={() =>
                    downloadImpactReport({ analysisData, repository })
                  }
                >
                  <DownloadIcon className="icon-svg icon-sm" />
                  <span>Export JSON Report</span>
                </button>
              ) : null}
            </div>
          </div>

          {hasCurrentAnalysis ? (
            <div className="inspector-section">
              <span className="inspector-section-title">Quick Impact Summary</span>
              <div className="inspector-mini-stats">
                <div className="mini-stat">
                  <span className="mini-stat-val">
                    {analysisData.impact.totalAffectedCount}
                  </span>
                  <span className="mini-stat-label">Affected</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-val">
                    {analysisData.impact.directDependents.length}
                  </span>
                  <span className="mini-stat-label">Direct</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-val">
                    {analysisData.impact.maxDepth}
                  </span>
                  <span className="mini-stat-label">Max Depth</span>
                </div>
              </div>
            </div>
          ) : null}

          {repository ? (
            <div className="inspector-section">
              <span className="inspector-section-title">Repository Context</span>
              <dl className="inspector-meta-list">
                <div className="inspector-meta-row">
                  <dt>Owner</dt>
                  <dd>{repository.owner}</dd>
                </div>
                <div className="inspector-meta-row">
                  <dt>Repository</dt>
                  <dd>{repository.repo}</dd>
                </div>
                <div className="inspector-meta-row">
                  <dt>Branch</dt>
                  <dd>
                    <code>{repository.defaultBranch}</code>
                  </dd>
                </div>
              </dl>
            </div>
          ) : null}
        </div>
      )}
    </aside>
  );
}

export default FileInspectorSidebar;
