import { useState } from 'react';

const SAMPLE_REPOS = [
  { label: 'expressjs/cors', url: 'https://github.com/expressjs/cors' },
  { label: 'axios/axios', url: 'https://github.com/axios/axios' },
];

/**
 * Controlled search form for submitting a public GitHub repository URL.
 * Performs basic client-side checks while relying on backend validation for security.
 */
function RepoSearchForm({ onInspect, loading, error }) {
  const [repoUrl, setRepoUrl] = useState('');
  const [localError, setLocalError] = useState('');

  const handleSubmit = (event) => {
    event.preventDefault();
    const trimmed = repoUrl.trim();

    if (!trimmed) {
      setLocalError('Please enter a public GitHub repository URL.');
      return;
    }

    setLocalError('');
    onInspect(trimmed);
  };

  const handleUseSample = (sampleUrl) => {
    setRepoUrl(sampleUrl);
    setLocalError('');
    onInspect(sampleUrl);
  };

  const displayError = localError || error;

  return (
    <section className="card repo-card" aria-labelledby="repo-heading">
      <div className="card-header">
        <h2 id="repo-heading">Inspect a Public GitHub Repository</h2>
        <span className="tag">.js · .jsx · .ts · .tsx</span>
      </div>

      <p className="card-description">
        Paste a public GitHub repository URL to inspect its metadata, explore
        supported JavaScript and TypeScript files, and view source code.
      </p>

      <form className="repo-form" onSubmit={handleSubmit} noValidate>
        <label htmlFor="repo-url-input" className="sr-only">
          GitHub Repository URL
        </label>
        <input
          id="repo-url-input"
          type="url"
          className="repo-input-active"
          placeholder="https://github.com/owner/repository"
          value={repoUrl}
          onChange={(event) => {
            setRepoUrl(event.target.value);
            if (localError) setLocalError('');
          }}
          disabled={loading}
          autoComplete="off"
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={loading}
        >
          {loading ? 'Loading Tree...' : 'Explore Repository'}
        </button>
      </form>

      <div className="sample-row">
        <span className="sample-label">Try an example:</span>
        {SAMPLE_REPOS.map((sample) => (
          <button
            key={sample.label}
            type="button"
            className="sample-chip"
            disabled={loading}
            onClick={() => handleUseSample(sample.url)}
          >
            {sample.label}
          </button>
        ))}
      </div>

      {displayError ? (
        <div className="status-alert status-alert-error" role="alert">
          <strong>Could not load repository:</strong> {displayError}
        </div>
      ) : null}
    </section>
  );
}

export default RepoSearchForm;
