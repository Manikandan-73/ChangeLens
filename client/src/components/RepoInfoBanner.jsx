import { BranchIcon } from './Icons.jsx';

/**
 * Compact repository summary bar showing repository name, owner, branch,
 * language, stars, supported file count, API quota, and connection status.
 */
function RepoInfoBanner({ repository, tree, rateLimit, health }) {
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
  const apiOnline = Boolean(health && health.status === 'ok');

  return (
    <section className="card repo-header-bar" aria-labelledby="repo-info-heading">
      <div className="repo-header-main">
        <div className="repo-header-identity">
          <div className="repo-title-row">
            <h2 id="repo-info-heading" className="repo-full-name">
              <a
                href={repository.htmlUrl}
                target="_blank"
                rel="noreferrer"
              >
                {repository.fullName}
              </a>
            </h2>
            <span className="branch-pill">
              <BranchIcon className="icon-svg icon-xs" />
              <span>{repository.defaultBranch}</span>
            </span>
            <span
              className={`status-pill ${apiOnline ? 'pill-success' : 'pill-neutral'}`}
            >
              {apiOnline ? 'API Connected' : 'API Status Unknown'}
            </span>
          </div>
          <p className="repo-description">
            {repository.description || 'No repository description provided.'}
          </p>
        </div>

        <div className="repo-compact-metrics">
          <div className="compact-metric">
            <span className="compact-metric-label">Owner</span>
            <span className="compact-metric-val">{repository.owner}</span>
          </div>
          <div className="compact-metric">
            <span className="compact-metric-label">Language</span>
            <span className="compact-metric-val">{repository.language}</span>
          </div>
          <div className="compact-metric">
            <span className="compact-metric-label">Stars</span>
            <span className="compact-metric-val">
              {repository.stars.toLocaleString()}
            </span>
          </div>
          <div className="compact-metric">
            <span className="compact-metric-label">JS/TS Files</span>
            <span className="compact-metric-val">{fileCountDisplay}</span>
          </div>
          <div className="compact-metric">
            <span className="compact-metric-label">GitHub Quota</span>
            <span className={`compact-metric-val ${isLowQuota ? 'quota-low' : ''}`}>
              {rateLimit
                ? `${rateLimit.remaining} / ${rateLimit.limit}`
                : 'Available'}
            </span>
          </div>
        </div>
      </div>

      {isLowQuota ? (
        <div className="status-alert status-alert-warning compact-alert" role="status">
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
        <div className="status-alert status-alert-warning compact-alert" role="status">
          <strong>Incomplete repository tree:</strong> GitHub truncated the
          recursive tree response after{' '}
          {tree.totalTreeEntries?.toLocaleString() || 'many'} entries, so the
          file count and explorer list are partial.
        </div>
      ) : null}

      {tree.fileListTruncated ? (
        <div className="status-alert status-alert-warning compact-alert" role="status">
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
