/**
 * Displays repository metadata and tree summary returned from POST /api/repos/inspect.
 */
function RepoInfoBanner({ repository, tree, rateLimit }) {
  if (!repository) {
    return null;
  }

  const totalSupported =
    tree.totalSupportedFileCount ?? tree.supportedFileCount ?? 0;

  let fileCountDisplay = tree.supportedFileCount.toLocaleString();
  if (tree.truncated) {
    fileCountDisplay = `${tree.supportedFileCount.toLocaleString()}+ (partial)`;
  } else if (tree.fileListTruncated) {
    fileCountDisplay = `${tree.supportedFileCount.toLocaleString()} of ${totalSupported.toLocaleString()}`;
  }

  const isLowQuota = Boolean(
    rateLimit && (rateLimit.isLowQuota || rateLimit.remaining <= 10)
  );

  return (
    <section className="card repo-info-card" aria-labelledby="repo-info-heading">
      <div className="repo-info-top">
        <div>
          <h2 id="repo-info-heading" className="repo-full-name">
            <a
              href={repository.htmlUrl}
              target="_blank"
              rel="noreferrer"
            >
              {repository.fullName}
            </a>
          </h2>
          <p className="repo-description">
            {repository.description || 'No repository description provided.'}
          </p>
        </div>

        <span className="branch-pill">
          Branch: <strong>{repository.defaultBranch}</strong>
        </span>
      </div>

      <div className="repo-meta-grid">
        <div className="repo-meta-item">
          <span className="status-label">Primary Language</span>
          <span className="repo-meta-value">{repository.language}</span>
        </div>
        <div className="repo-meta-item">
          <span className="status-label">Stars</span>
          <span className="repo-meta-value">
            {repository.stars.toLocaleString()}
          </span>
        </div>
        <div className="repo-meta-item">
          <span className="status-label">Supported JS/TS Files</span>
          <span className="repo-meta-value">{fileCountDisplay}</span>
        </div>
        <div className="repo-meta-item">
          <span className="status-label">GitHub API Quota</span>
          <span
            className={`repo-meta-value ${isLowQuota ? 'quota-low' : ''}`}
          >
            {rateLimit
              ? `${rateLimit.remaining} / ${rateLimit.limit} left`
              : 'Available'}
          </span>
        </div>
      </div>

      {isLowQuota ? (
        <div className="status-alert status-alert-warning" role="status">
          <strong>Low GitHub API quota:</strong> Only {rateLimit.remaining}{' '}
          requests remaining
          {rateLimit.resetAt
            ? ` (resets at ${new Date(rateLimit.resetAt).toLocaleTimeString()})`
            : ''}
          . Configure an optional public-repo <code>GITHUB_TOKEN</code> on the
          server for 5,000 requests/hour.
        </div>
      ) : null}

      {tree.truncated ? (
        <div className="status-alert status-alert-warning" role="status">
          <strong>Incomplete repository tree:</strong> GitHub truncated the
          recursive tree response after{' '}
          {tree.totalTreeEntries?.toLocaleString() || 'many'} entries, so the
          file count and explorer list are partial.
        </div>
      ) : null}

      {tree.fileListTruncated ? (
        <div className="status-alert status-alert-warning" role="status">
          <strong>Large repository limit applied:</strong> Displaying the first{' '}
          {tree.supportedFileCount.toLocaleString()} of{' '}
          {totalSupported.toLocaleString()} JS/TS files to keep the explorer
          responsive.
        </div>
      ) : null}
    </section>
  );
}

export default RepoInfoBanner;
