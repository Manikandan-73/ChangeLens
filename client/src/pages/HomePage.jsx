import { useCallback, useEffect, useState } from 'react';
import Header from '../components/Header.jsx';
import RepoInputPlaceholder from '../components/RepoInputPlaceholder.jsx';
import SystemStatusCard from '../components/SystemStatusCard.jsx';
import { fetchHealthStatus } from '../services/api.js';

/**
 * Landing page for Phase 1 showing the project overview,
 * Phase 2 repository input placeholder, and live /api/health status.
 */
function HomePage() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const data = await fetchHealthStatus();
      setHealth(data);
    } catch (err) {
      const message =
        err.response?.data?.message ||
        err.message ||
        'Unable to connect to the ChangeLens backend.';
      setHealth(null);
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  return (
    <div className="page-shell">
      <Header />

      <main className="container main-content">
        <section className="hero">
          <p className="eyebrow">MERN Architecture · Static Dependency Impact</p>
          <h1>Understand the blast radius of every code change.</h1>
          <p className="hero-description">
            <strong>ChangeLens – GitHub Code Change Impact Analyzer</strong> helps
            developers analyze public GitHub repositories, map JavaScript and
            TypeScript file dependencies, and identify potentially affected
            components before modifying source files.
          </p>
        </section>

        <RepoInputPlaceholder />

        <SystemStatusCard
          health={health}
          loading={loading}
          error={error}
          onRefresh={loadHealth}
        />
      </main>

      <footer className="site-footer">
        <div className="container">
          <p>ChangeLens · Phase 1 Project Foundation</p>
        </div>
      </footer>
    </div>
  );
}

export default HomePage;
