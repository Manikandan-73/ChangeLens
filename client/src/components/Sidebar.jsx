import {
  BookmarkIcon,
  BrandLensIcon,
  ExplorerIcon,
  ImpactGraphIcon,
  OverviewIcon,
  RefreshIcon,
} from './Icons.jsx';

/**
 * Fixed dark-navy left navigation sidebar with workspace switching
 * and a compact system connectivity status block near the bottom.
 */
function Sidebar({
  activeView,
  onSelectView,
  repoData,
  analysisData,
  savedReportsCount,
  health,
  healthLoading,
  healthError,
  onRefreshHealth,
  mobileOpen,
  onCloseMobile,
}) {
  const apiOnline = Boolean(health && health.status === 'ok');
  const dbStatus = health?.database?.status || 'unknown';
  const dbConnected = dbStatus === 'connected';

  const navItems = [
    {
      id: 'overview',
      label: 'Overview',
      icon: OverviewIcon,
      badge: null,
    },
    {
      id: 'explorer',
      label: 'Repository Explorer',
      icon: ExplorerIcon,
      badge: repoData?.tree?.supportedFileCount
        ? repoData.tree.supportedFileCount.toLocaleString()
        : null,
    },
    {
      id: 'analysis',
      label: 'Impact Analysis',
      icon: ImpactGraphIcon,
      badge: analysisData?.impact
        ? String(analysisData.impact.totalAffectedCount)
        : null,
    },
    {
      id: 'reports',
      label: 'Saved Reports',
      icon: BookmarkIcon,
      badge:
        typeof savedReportsCount === 'number' && savedReportsCount > 0
          ? String(savedReportsCount)
          : null,
    },
  ];

  const handleNavClick = (viewId) => {
    onSelectView(viewId);
    onCloseMobile?.();
  };

  return (
    <>
      {mobileOpen ? (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={`app-sidebar ${mobileOpen ? 'is-open' : ''}`}
        aria-label="Primary Workspace Navigation"
      >
        <div className="sidebar-brand">
          <div className="sidebar-logo-mark">
            <BrandLensIcon className="icon-svg icon-brand" />
          </div>
          <div className="sidebar-brand-text">
            <span className="sidebar-brand-name">ChangeLens</span>
            <span className="sidebar-brand-sub">Impact Analyzer</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          <span className="sidebar-section-label">Workspace</span>
          <ul className="sidebar-nav-list">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;

              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`sidebar-nav-btn ${isActive ? 'is-active' : ''}`}
                    onClick={() => handleNavClick(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <Icon className="icon-svg sidebar-nav-icon" />
                    <span className="sidebar-nav-label">{item.label}</span>
                    {item.badge !== null ? (
                      <span className="sidebar-nav-badge">{item.badge}</span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-status-header">
            <span className="sidebar-section-label">System Status</span>
            <button
              type="button"
              className="sidebar-refresh-btn"
              onClick={onRefreshHealth}
              disabled={healthLoading}
              title="Refresh system health"
              aria-label="Refresh system health"
            >
              <RefreshIcon
                className={`icon-svg icon-sm ${healthLoading ? 'is-spinning' : ''}`}
              />
            </button>
          </div>

          <div className="sidebar-status-rows">
            <div className="sidebar-status-row">
              <span
                className={`status-dot ${
                  healthLoading
                    ? 'dot-neutral'
                    : apiOnline
                      ? 'dot-success'
                      : 'dot-error'
                }`}
              />
              <span className="sidebar-status-name">Express API</span>
              <span className="sidebar-status-val">
                {healthLoading ? 'Checking' : apiOnline ? 'Online' : 'Offline'}
              </span>
            </div>

            <div className="sidebar-status-row">
              <span
                className={`status-dot ${
                  healthLoading
                    ? 'dot-neutral'
                    : dbConnected
                      ? 'dot-success'
                      : 'dot-warning'
                }`}
              />
              <span className="sidebar-status-name">MongoDB</span>
              <span className="sidebar-status-val">
                {healthLoading
                  ? 'Checking'
                  : healthError
                    ? 'Unknown'
                    : dbStatus}
              </span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
