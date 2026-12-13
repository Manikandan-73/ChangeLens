/**
 * Placeholder section for the Phase 2 GitHub repository analysis input.
 * Kept intentionally non-functional in Phase 1 (no mock analysis).
 */
function RepoInputPlaceholder() {
  return (
    <section className="card repo-card" aria-labelledby="repo-heading">
      <div className="card-header">
        <h2 id="repo-heading">Repository Dependency Analysis</h2>
        <span className="tag">Coming in Phase 2</span>
      </div>
      <p className="card-description">
        Enter a public GitHub repository URL to index JavaScript and TypeScript
        files, construct the module dependency graph, and inspect which components
        are impacted when a source file changes.
      </p>

      <form
        className="repo-form"
        onSubmit={(event) => event.preventDefault()}
      >
        <label htmlFor="repo-url-input" className="sr-only">
          GitHub Repository URL
        </label>
        <input
          id="repo-url-input"
          type="url"
          className="repo-input"
          placeholder="https://github.com/owner/repository (Available in Phase 2)"
          disabled
          aria-disabled="true"
        />
        <button
          type="button"
          className="btn btn-primary"
          disabled
          aria-disabled="true"
        >
          Analyze Repository
        </button>
      </form>
    </section>
  );
}

export default RepoInputPlaceholder;
