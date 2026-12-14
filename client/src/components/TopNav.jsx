import { BranchIcon, MenuIcon } from './Icons.jsx';

const VIEW_LABELS = {
  overview: 'Overview',
  explorer: 'Repository Explorer',
  analysis: 'Impact Analysis',
  reports: 'Saved Reports',
};

/**
 * Compact top workspace bar showing current section breadcrumb,
 * loaded repository metadata (owner/repo, branch), and API connection status.
 */
function TopNav({
  activeView,
  repoData,
  health,
  healthLoading,
  onToggleMobileNav,
  onSelectView,
}) {
  const apiOnline = Boolean(health && health.status === 'ok');
  const repository = repoData?.repository;
  const rateLimit = repoData?.rateLimit;

  return (
    <header className="top-nav">
      <div className="top-nav-left">
        <button
          type="button"
          className="mobile-nav-trigger"
          onClick={onToggleMobileNav}
          aria-label="Open navigation menu"
        >
          <MenuIcon className="icon-svg" />
        </button>

        <div className="top-breadcrumb">
          <span className="breadcrumb-root">ChangeLens</span>
          <span className="breadcrumb-sep" aria-hidden="true">
            /
          </span>
          <span className="breadcrumb-current">
            {VIEW_LABELS[activeView] || 'Workspace'}
          </span>
        </div>
      </div>

      <div className="top-nav-right">
        {repository ? (
          <div className="top-repo-context">
            <button
              type="button"
              className="top-repo-pill"
              onClick={() => onSelectView('explorer')}
              title={`Owner: ${repository.owner}`}
            >
              <span className="top-repo-owner">{repository.owner}</span>
              <span className="top-repo-slash">/</span>
              <span className="top-repo-name">{repository.repo}</span>
            </button>

            <span className="top-branch-pill" title="Default branch">
              <BranchIcon className="icon-svg icon-xs" />
              <span>{repository.defaultBranch}</span>
            </span>

            {rateLimit ? (
              <span
                className={`top-quota-pill ${
                  rateLimit.isLowQuota || rateLimit.remaining <= 10
                    ? 'is-low'
                    : ''
                }`}
                title="Remaining GitHub REST API requests"
              >
                {rateLimit.remaining}/{rateLimit.limit} API
              </span>
            ) : null}
          </div>
        ) : (
          <span className="top-no-repo">No repository loaded</span>
        )}

        <span
          className={`top-conn-pill ${
            healthLoading
              ? 'is-neutral'
              : apiOnline
                ? 'is-online'
                : 'is-offline'
          }`}
        >
          <span className="conn-dot" aria-hidden="true" />
          {healthLoading ? 'Checking' : apiOnline ? 'Connected' : 'Offline'}
        </span>
      </div>
    </header>
  );
}

export default TopNav;
