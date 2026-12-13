import { useEffect, useMemo, useState } from 'react';

const MAX_RENDERED_LINES = 1500;
const MAX_LINE_PREVIEW_CHARS = 2000;

const formatFileSize = (bytes) => {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
};

/**
 * Displays decoded source code for the currently selected repository file,
 * with explicit empty, loading, error, and large-file rendering guards.
 */
function CodeViewer({
  selectedPath,
  fileData,
  loading,
  error,
  onAnalyzeImpact,
  analysisLoading,
}) {
  const [copied, setCopied] = useState(false);
  const [showAllLines, setShowAllLines] = useState(false);

  useEffect(() => {
    setShowAllLines(false);
    setCopied(false);
  }, [selectedPath]);

  const lines = useMemo(() => {
    if (fileData?.content === undefined || fileData?.content === null) {
      return [];
    }
    return fileData.content.split(/\r?\n/);
  }, [fileData]);

  const isLineCountCapped = !showAllLines && lines.length > MAX_RENDERED_LINES;
  const visibleLines = useMemo(
    () => (isLineCountCapped ? lines.slice(0, MAX_RENDERED_LINES) : lines),
    [isLineCountCapped, lines]
  );
  const hasLongLines = useMemo(
    () => visibleLines.some((line) => line.length > MAX_LINE_PREVIEW_CHARS),
    [visibleLines]
  );

  const handleCopy = async () => {
    if (!fileData?.content || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(fileData.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  if (!selectedPath) {
    return (
      <section className="card viewer-panel" aria-labelledby="viewer-heading">
        <h3 id="viewer-heading" className="sr-only">
          Source Code Viewer
        </h3>
        <div className="viewer-empty">
          <p className="viewer-empty-title">No file selected</p>
          <p className="viewer-empty-subtitle">
            Choose any JavaScript or TypeScript file from the explorer on the
            left to fetch and inspect its source code.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="card viewer-panel" aria-labelledby="viewer-heading">
      <div className="viewer-toolbar">
        <div className="viewer-path-wrap">
          <h3 id="viewer-heading" className="viewer-path" title={selectedPath}>
            {selectedPath}
          </h3>
          {fileData && !loading && !error ? (
            <span className="viewer-stats">
              {lines.length.toLocaleString()} lines · {formatFileSize(fileData.size)}
            </span>
          ) : null}
        </div>

        <div className="viewer-actions">
          {onAnalyzeImpact ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onAnalyzeImpact(selectedPath)}
              disabled={analysisLoading}
            >
              {analysisLoading ? 'Analyzing...' : 'Analyze Impact'}
            </button>
          ) : null}

          {fileData && !loading && !error ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCopy}
            >
              {copied ? 'Copied' : 'Copy Source'}
            </button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <div className="viewer-loading" role="status">
          Fetching <code>{selectedPath}</code> from GitHub...
        </div>
      ) : error ? (
        <div className="status-alert status-alert-error" role="alert">
          <strong>Unable to load file:</strong> {error}
        </div>
      ) : fileData ? (
        <>
          {hasLongLines ? (
            <div className="status-alert status-alert-warning viewer-notice" role="status">
              Long minified lines (&gt;{MAX_LINE_PREVIEW_CHARS} chars) are truncated
              in the preview to keep scrolling smooth. Use <strong>Copy Source</strong>{' '}
              for the full text.
            </div>
          ) : null}

          <div className="code-scroll">
            <table className="code-table">
              <tbody>
                {visibleLines.map((line, index) => {
                  const displayLine =
                    line.length > MAX_LINE_PREVIEW_CHARS
                      ? `${line.slice(0, MAX_LINE_PREVIEW_CHARS)} … [line truncated]`
                      : line;

                  return (
                    <tr key={index}>
                      <td className="line-number" aria-hidden="true">
                        {index + 1}
                      </td>
                      <td className="line-code">
                        <code>{displayLine || ' '}</code>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {isLineCountCapped ? (
            <div className="viewer-footer-bar">
              <span>
                Showing first {MAX_RENDERED_LINES.toLocaleString()} of{' '}
                {lines.length.toLocaleString()} lines.
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowAllLines(true)}
              >
                Show All Lines
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

export default CodeViewer;
