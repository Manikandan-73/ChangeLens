import { BranchIcon, RefreshIcon, TrashIcon } from './Icons.jsx';

/**
 * Displays previously saved MongoDB impact analysis reports and lets the user
 * reload any saved snapshot into the Impact Analysis view or remove old entries.
 */
function SavedReportsPanel({
  reports,
  loading,
  error,
  openingReportId,
  deletingReportId,
  onRefresh,
  onOpenReport,
  onDeleteReport,
  onGoToOverview,
}) {
  return (
    <section className="saved-reports-workspace" aria-labelledby="saved-reports-heading">
      <div className="card">
        <div className="card-header">
          <div>
            <div className="impact-title-row">
              <h2 id="saved-reports-heading">Saved Impact Reports</h2>
              <span className="tag">{reports.length} stored in MongoDB</span>
            </div>
            <p className="view-subtitle">
              Persisted analysis snapshots remain available across backend restarts.
            </p>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onRefresh}
            disabled={loading}
          >
            <RefreshIcon
              className={`icon-svg icon-xs ${loading ? 'is-spinning' : ''}`}
            />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>

        {error ? (
          <div className="status-alert status-alert-error" role="alert">
            <strong>Could not load saved reports:</strong> {error}
          </div>
        ) : null}

        {loading && reports.length === 0 ? (
          <div className="impact-loading" role="status">
            <strong>Loading saved reports from MongoDB...</strong>
          </div>
        ) : reports.length === 0 && !error ? (
          <div className="empty-workspace-card">
            <h3>No saved reports yet</h3>
            <p>
              Inspect a repository, run Impact Analysis on a file, and click{' '}
              <strong>Save Report</strong> to store it in MongoDB.
            </p>
            {onGoToOverview ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onGoToOverview}
              >
                Inspect a Repository
              </button>
            ) : null}
          </div>
        ) : reports.length > 0 ? (
          <div className="saved-reports-list">
            {reports.map((report) => {
              const isOpening = openingReportId === report.id;
              const isDeleting = deletingReportId === report.id;

              return (
                <article key={report.id} className="saved-report-row">
                  <div className="saved-report-main">
                    <div className="saved-report-title-line">
                      <strong className="saved-report-repo">
                        {report.repository?.fullName}
                      </strong>
                      <span className="branch-pill">
                        <BranchIcon className="icon-svg icon-xs" />
                        <span>{report.branch}</span>
                      </span>
                      <span
                        className={`status-pill ${
                          report.completeness?.isComplete
                            ? 'pill-success'
                            : 'pill-warning'
                        }`}
                      >
                        {report.completeness?.isComplete ? 'Complete' : 'Partial'}
                      </span>
                    </div>

                    <div className="saved-report-file">
                      Target: <code>{report.targetFile}</code>
                    </div>

                    <div className="saved-report-meta">
                      <span>
                        <strong>{report.summary?.totalAffectedCount ?? 0}</strong>{' '}
                        affected
                      </span>
                      <span>·</span>
                      <span>
                        <strong>{report.summary?.directDependentCount ?? 0}</strong>{' '}
                        direct
                      </span>
                      <span>·</span>
                      <span>
                        max depth <strong>{report.summary?.maxDepth ?? 0}</strong>
                      </span>
                      <span>·</span>
                      <span>
                        Saved{' '}
                        {report.createdAt
                          ? new Date(report.createdAt).toLocaleString()
                          : 'recently'}
                      </span>
                    </div>
                  </div>

                  <div className="saved-report-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onOpenReport(report.id)}
                      disabled={isOpening || isDeleting}
                    >
                      {isOpening ? 'Opening...' : 'Open Report'}
                    </button>

                    {onDeleteReport ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onDeleteReport(report.id)}
                        disabled={isOpening || isDeleting}
                        title="Delete saved report"
                        aria-label={`Delete report for ${report.targetFile}`}
                      >
                        <TrashIcon className="icon-svg icon-xs" />
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}
      </div>
    </section>
  );
}

export default SavedReportsPanel;
