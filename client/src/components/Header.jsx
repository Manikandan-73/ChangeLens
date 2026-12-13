/**
 * Top navigation header displaying the ChangeLens brand and phase badge.
 */
function Header() {
  return (
    <header className="site-header">
      <div className="container header-inner">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            CL
          </span>
          <div>
            <span className="brand-name">ChangeLens</span>
            <span className="brand-subtitle">GitHub Code Change Impact Analyzer</span>
          </div>
        </div>
        <span className="phase-badge">Phase 3 · Impact Analysis</span>
      </div>
    </header>
  );
}

export default Header;
