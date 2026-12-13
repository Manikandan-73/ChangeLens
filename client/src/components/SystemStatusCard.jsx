/**
 * Displays live API and MongoDB connection status fetched from GET /api/health.
 */
function SystemStatusCard({ health, loading, error, onRefresh }) {
  const apiConnected = Boolean(health && health.status === 'ok');
  const dbStatus = health?.database?.status || 'unknown';
  const dbConnected = dbStatus === 'connected';

  return (
    <section className="card status-card" aria-labelledby="status-heading">
      <div className="card-header">
        <h2 id="status-heading">System Connectivity</h2>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onRefresh}
          disabled={loading}
        >
          {loading ? 'Checking...' : 'Refresh Status'}
        </button>
      </div>

      {error ? (
        <div className="status-alert status-alert-error" role="alert">
          <strong>Backend unreachable:</strong> {error}
        </div>
      ) : null}

      <div className="status-grid">
        <div className="status-item">
          <span className="status-label">Express API</span>
          <span
            className={`status-pill ${
              loading ? 'pill-neutral' : apiConnected ? 'pill-success' : 'pill-error'
            }`}
          >
            {loading ? 'Checking...' : apiConnected ? 'Online' : 'Offline'}
          </span>
        </div>

        <div className="status-item">
          <span className="status-label">MongoDB Status</span>
          <span
            className={`status-pill ${
              loading
                ? 'pill-neutral'
                : dbConnected
                  ? 'pill-success'
                  : 'pill-warning'
            }`}
          >
            {loading ? 'Checking...' : error ? 'Unknown' : dbStatus}
          </span>
        </div>

        <div className="status-item">
          <span className="status-label">API Base URL</span>
          <code className="status-code">
            {import.meta.env.VITE_API_URL || 'http://localhost:5000/api'}
          </code>
        </div>

        <div className="status-item">
          <span className="status-label">Last Checked</span>
          <span className="status-meta">
            {health?.timestamp
              ? new Date(health.timestamp).toLocaleTimeString()
              : 'Not available'}
          </span>
        </div>
      </div>

      {health?.database?.error && !dbConnected ? (
        <p className="status-note">
          Database detail: {health.database.error}
        </p>
      ) : null}
    </section>
  );
}

export default SystemStatusCard;
