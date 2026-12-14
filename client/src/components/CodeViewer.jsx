import { useEffect, useMemo, useState } from 'react';
import { tokenizeCodeLine } from '../utils/syntaxHighlight.js';
import { ImpactGraphIcon } from './Icons.jsx';

const MAX_RENDERED_LINES = 1500;
const MAX_LINE_PREVIEW_CHARS = 2000;

const formatFileSize = (bytes) => {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
};

/**
 * IDE-style dark code viewer with line numbers, safe JS/TS syntax highlighting,
 * and explicit empty, loading, error, and large-file rendering guards.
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
      <section className="ide-panel editor-panel" aria-labelledby="viewer-heading">
        <div className="editor-header-bar">
          <h3 id="viewer-heading" className="editor-title-muted">
            Source Editor
          </h3>
        </div>
        <div className="editor-empty">
          <p className="editor-empty-title">Select a source file</p>
          <p className="editor-empty-subtitle">
            Choose any JavaScript or TypeScript file from the Explorer on the
            left to view its source code and run change impact analysis.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="ide-panel editor-panel" aria-labelledby="viewer-heading">
      <div className="editor-header-bar">
        <div className="editor-tab-info">
          <span className="editor-file-dot" aria-hidden="true" />
          <h3 id="viewer-heading" className="editor-path" title={selectedPath}>
            {selectedPath}
          </h3>
          {fileData && !loading && !error ? (
            <span className="editor-stats">
              {lines.length.toLocaleString()} lines · {formatFileSize(fileData.size)}
            </span>
          ) : null}
        </div>

        <div className="editor-actions">
          {fileData && !loading && !error ? (
            <button
              type="button"
              className="btn btn-editor-ghost btn-sm"
              onClick={handleCopy}
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          ) : null}

          {onAnalyzeImpact ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onAnalyzeImpact(selectedPath)}
              disabled={analysisLoading}
            >
              <ImpactGraphIcon className="icon-svg icon-xs" />
              <span>{analysisLoading ? 'Analyzing...' : 'Analyze Impact'}</span>
            </button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <div className="editor-loading" role="status">
          Fetching <code>{selectedPath}</code> from GitHub...
        </div>
      ) : error ? (
        <div className="editor-error-wrap">
          <div className="status-alert status-alert-error" role="alert">
            <strong>Unable to load file:</strong> {error}
          </div>
        </div>
      ) : fileData ? (
        <>
          {hasLongLines ? (
            <div className="editor-notice" role="status">
              Long minified lines (&gt;{MAX_LINE_PREVIEW_CHARS} chars) are truncated
              for smooth scrolling. Use <strong>Copy</strong> for the full text.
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
                  const tokens = tokenizeCodeLine(displayLine);

                  return (
                    <tr key={index} className="code-row">
                      <td className="line-number" aria-hidden="true">
                        {index + 1}
                      </td>
                      <td className="line-code">
                        <code>
                          {tokens.map((token, tokenIdx) => (
                            <span
                              key={tokenIdx}
                              className={
                                token.type === 'plain'
                                  ? undefined
                                  : `tok-${token.type}`
                              }
                            >
                              {token.text}
                            </span>
                          ))}
                        </code>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {isLineCountCapped ? (
            <div className="editor-footer-bar">
              <span>
                Showing first {MAX_RENDERED_LINES.toLocaleString()} of{' '}
                {lines.length.toLocaleString()} lines.
              </span>
              <button
                type="button"
                className="btn btn-editor-ghost btn-sm"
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
