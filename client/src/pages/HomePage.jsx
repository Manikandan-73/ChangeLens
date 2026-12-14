import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CodeViewer from '../components/CodeViewer.jsx';
import DependencyGraphView from '../components/DependencyGraphView.jsx';
import FileExplorer from '../components/FileExplorer.jsx';
import FileInspectorSidebar from '../components/FileInspectorSidebar.jsx';
import ImpactSummaryPanel from '../components/ImpactSummaryPanel.jsx';
import RepoInfoBanner from '../components/RepoInfoBanner.jsx';
import RepoSearchForm from '../components/RepoSearchForm.jsx';
import SavedReportsPanel from '../components/SavedReportsPanel.jsx';
import Sidebar from '../components/Sidebar.jsx';
import SystemStatusCard from '../components/SystemStatusCard.jsx';
import TopNav from '../components/TopNav.jsx';
import {
  analyzeFileImpact,
  deleteSavedReportById,
  fetchHealthStatus,
  fetchRepositoryFile,
  fetchSavedReportById,
  fetchSavedReports,
  inspectRepository,
  isRequestCanceled,
  saveImpactReport,
} from '../services/api.js';

/**
 * Extracts a clear user-facing error message from an Axios failure.
 */
const extractApiErrorMessage = (err, fallback) =>
  err.response?.data?.message || err.message || fallback;

/**
 * Main developer workspace coordinating Overview, 3-panel Repository Explorer IDE,
 * and Impact Analysis views while preserving all request guards and caches.
 */
function HomePage() {
  const [activeView, setActiveView] = useState('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [health, setHealth] = useState(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState('');

  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState('');
  const [repoData, setRepoData] = useState(null);

  const [selectedPath, setSelectedPath] = useState('');
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState('');
  const [fileData, setFileData] = useState(null);

  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const [analysisData, setAnalysisData] = useState(null);

  const [savedReports, setSavedReports] = useState([]);
  const [savedReportsLoading, setSavedReportsLoading] = useState(false);
  const [savedReportsError, setSavedReportsError] = useState('');
  const [saveLoading, setSaveLoading] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedReportId, setSavedReportId] = useState(null);
  const [openingReportId, setOpeningReportId] = useState(null);
  const [deletingReportId, setDeletingReportId] = useState(null);

  // Monotonic request IDs + AbortControllers guard against out-of-order responses
  // across repository switches, file switches, and impact analysis runs.
  const inspectRequestIdRef = useRef(0);
  const fileRequestIdRef = useRef(0);
  const analysisRequestIdRef = useRef(0);
  const reportRequestIdRef = useRef(0);
  const inspectAbortRef = useRef(null);
  const fileAbortRef = useRef(null);
  const analysisAbortRef = useRef(null);
  const reportAbortRef = useRef(null);

  // Bounded client-side caches avoid redundant API calls within the session.
  const fileCacheRef = useRef(new Map());
  const analysisCacheRef = useRef(new Map());

  useEffect(() => {
    return () => {
      inspectAbortRef.current?.abort();
      fileAbortRef.current?.abort();
      analysisAbortRef.current?.abort();
      reportAbortRef.current?.abort();
    };
  }, []);

  const loadHealth = useCallback(async () => {
    setHealthLoading(true);
    setHealthError('');

    try {
      const data = await fetchHealthStatus();
      setHealth(data);
    } catch (err) {
      setHealth(null);
      setHealthError(
        extractApiErrorMessage(err, 'Unable to connect to the ChangeLens backend.')
      );
    } finally {
      setHealthLoading(false);
    }
  }, []);

  const loadSavedReports = useCallback(async () => {
    setSavedReportsLoading(true);
    setSavedReportsError('');

    try {
      const data = await fetchSavedReports();
      setSavedReports(Array.isArray(data.reports) ? data.reports : []);
    } catch (err) {
      setSavedReportsError(
        extractApiErrorMessage(err, 'Unable to load saved reports from MongoDB.')
      );
    } finally {
      setSavedReportsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
    loadSavedReports();
  }, [loadHealth, loadSavedReports]);

  const resetAnalysisState = () => {
    analysisAbortRef.current?.abort();
    analysisAbortRef.current = null;
    analysisRequestIdRef.current += 1;
    setAnalysisLoading(false);
    setAnalysisError('');
    setAnalysisData(null);
    setSaveLoading(false);
    setSaveError('');
    setSavedReportId(null);
  };

  const handleInspectRepository = async (repoUrl) => {
    inspectAbortRef.current?.abort();
    fileAbortRef.current?.abort();
    resetAnalysisState();

    const inspectRequestId = inspectRequestIdRef.current + 1;
    inspectRequestIdRef.current = inspectRequestId;
    fileRequestIdRef.current += 1;

    const controller = new AbortController();
    inspectAbortRef.current = controller;
    fileAbortRef.current = null;

    setInspectLoading(true);
    setInspectError('');
    setSelectedPath('');
    setFileData(null);
    setFileError('');
    setFileLoading(false);

    try {
      const data = await inspectRepository(repoUrl, {
        signal: controller.signal,
      });

      if (inspectRequestIdRef.current !== inspectRequestId) {
        return;
      }

      setRepoData(data);
      setActiveView('explorer');
    } catch (err) {
      if (
        isRequestCanceled(err) ||
        inspectRequestIdRef.current !== inspectRequestId
      ) {
        return;
      }

      setRepoData(null);
      setInspectError(
        extractApiErrorMessage(err, 'Failed to inspect GitHub repository.')
      );
    } finally {
      if (inspectRequestIdRef.current === inspectRequestId) {
        setInspectLoading(false);
      }
    }
  };

  const handleSelectFile = async (fileEntry) => {
    if (!repoData?.repository) return;

    fileAbortRef.current?.abort();
    resetAnalysisState();

    const activeInspectId = inspectRequestIdRef.current;
    const requestId = fileRequestIdRef.current + 1;
    fileRequestIdRef.current = requestId;

    setSelectedPath(fileEntry.path);
    setFileData(null);
    setFileError('');

    if (fileEntry.isTooLarge) {
      fileAbortRef.current = null;
      setFileLoading(false);
      setFileError(
        'This file exceeds the 500 KB preview limit and cannot be loaded inline.'
      );
      return;
    }

    const { owner, repo, defaultBranch } = repoData.repository;
    const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}@${defaultBranch}:${fileEntry.path}`;
    const cachedFile = fileCacheRef.current.get(cacheKey);
    if (cachedFile) {
      fileAbortRef.current = null;
      setFileLoading(false);
      setFileData(cachedFile);
      return;
    }

    const controller = new AbortController();
    fileAbortRef.current = controller;
    setFileLoading(true);

    try {
      const data = await fetchRepositoryFile(
        {
          owner,
          repo,
          path: fileEntry.path,
          ref: defaultBranch,
        },
        { signal: controller.signal }
      );

      if (
        fileRequestIdRef.current !== requestId ||
        inspectRequestIdRef.current !== activeInspectId
      ) {
        return;
      }

      if (fileCacheRef.current.size >= 50) {
        const oldestKey = fileCacheRef.current.keys().next().value;
        if (oldestKey !== undefined) {
          fileCacheRef.current.delete(oldestKey);
        }
      }
      fileCacheRef.current.set(cacheKey, data.file);

      setFileData(data.file);
      if (data.rateLimit) {
        setRepoData((prev) =>
          prev ? { ...prev, rateLimit: data.rateLimit } : prev
        );
      }
    } catch (err) {
      if (
        isRequestCanceled(err) ||
        fileRequestIdRef.current !== requestId ||
        inspectRequestIdRef.current !== activeInspectId
      ) {
        return;
      }

      setFileError(
        extractApiErrorMessage(err, 'Unable to fetch file contents from GitHub.')
      );
    } finally {
      if (
        fileRequestIdRef.current === requestId &&
        inspectRequestIdRef.current === activeInspectId
      ) {
        setFileLoading(false);
      }
    }
  };

  const handleSelectFilePath = (targetPath) => {
    if (!targetPath) return;

    if (
      repoData?.repository &&
      analysisData?.repository?.fullName &&
      repoData.repository.fullName !== analysisData.repository.fullName
    ) {
      return;
    }

    if (!repoData?.repository) {
      return;
    }

    const matched = repoData.tree?.files?.find(
      (file) => file.path === targetPath
    );
    if (matched) {
      handleSelectFile(matched);
      setActiveView('explorer');
    } else {
      handleSelectFile({ path: targetPath, isTooLarge: false });
      setActiveView('explorer');
    }
  };

  const handleAnalyzeImpact = async (targetPath = selectedPath) => {
    if (!repoData?.repository || !targetPath) return;

    analysisAbortRef.current?.abort();
    setActiveView('analysis');

    const activeInspectId = inspectRequestIdRef.current;
    const activeFileId = fileRequestIdRef.current;
    const analysisRequestId = analysisRequestIdRef.current + 1;
    analysisRequestIdRef.current = analysisRequestId;

    setSaveError('');
    setSavedReportId(null);

    const { owner, repo, defaultBranch } = repoData.repository;
    const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}@${defaultBranch}:${targetPath}`;
    const cachedAnalysis = analysisCacheRef.current.get(cacheKey);
    if (cachedAnalysis) {
      analysisAbortRef.current = null;
      setAnalysisLoading(false);
      setAnalysisError('');
      setAnalysisData(cachedAnalysis);
      return;
    }

    const controller = new AbortController();
    analysisAbortRef.current = controller;
    setAnalysisLoading(true);
    setAnalysisError('');
    setAnalysisData(null);

    try {
      const data = await analyzeFileImpact(
        {
          owner,
          repo,
          branch: defaultBranch,
          targetFile: targetPath,
        },
        { signal: controller.signal }
      );

      if (
        analysisRequestIdRef.current !== analysisRequestId ||
        inspectRequestIdRef.current !== activeInspectId ||
        fileRequestIdRef.current !== activeFileId
      ) {
        return;
      }

      if (data.completeness?.isComplete) {
        if (analysisCacheRef.current.size >= 25) {
          const oldestKey = analysisCacheRef.current.keys().next().value;
          if (oldestKey !== undefined) {
            analysisCacheRef.current.delete(oldestKey);
          }
        }
        analysisCacheRef.current.set(cacheKey, data);
      }

      setAnalysisData(data);
      if (data.rateLimit) {
        setRepoData((prev) =>
          prev ? { ...prev, rateLimit: data.rateLimit } : prev
        );
      }
    } catch (err) {
      if (
        isRequestCanceled(err) ||
        analysisRequestIdRef.current !== analysisRequestId ||
        inspectRequestIdRef.current !== activeInspectId ||
        fileRequestIdRef.current !== activeFileId
      ) {
        return;
      }

      setAnalysisError(
        extractApiErrorMessage(err, 'Unable to complete dependency impact analysis.')
      );
    } finally {
      if (
        analysisRequestIdRef.current === analysisRequestId &&
        inspectRequestIdRef.current === activeInspectId &&
        fileRequestIdRef.current === activeFileId
      ) {
        setAnalysisLoading(false);
      }
    }
  };

  const handleSaveReport = async () => {
    if (!analysisData?.impact || saveLoading) return;

    const requestId = analysisRequestIdRef.current;
    setSaveLoading(true);
    setSaveError('');

    try {
      const data = await saveImpactReport({
        analysisData,
        repository: repoData?.repository,
      });

      if (analysisRequestIdRef.current !== requestId) {
        return;
      }

      setSavedReportId(data.report?.id || 'saved');
      await loadSavedReports();
    } catch (err) {
      if (analysisRequestIdRef.current !== requestId) {
        return;
      }
      setSaveError(
        extractApiErrorMessage(err, 'Unable to save report to MongoDB.')
      );
    } finally {
      if (analysisRequestIdRef.current === requestId) {
        setSaveLoading(false);
      }
    }
  };

  const handleOpenSavedReport = async (reportId) => {
    reportAbortRef.current?.abort();
    analysisAbortRef.current?.abort();

    const requestId = reportRequestIdRef.current + 1;
    reportRequestIdRef.current = requestId;
    analysisRequestIdRef.current += 1;

    const controller = new AbortController();
    reportAbortRef.current = controller;
    setOpeningReportId(reportId);
    setSavedReportsError('');

    try {
      const data = await fetchSavedReportById(reportId, {
        signal: controller.signal,
      });

      if (reportRequestIdRef.current !== requestId) {
        return;
      }

      const saved = data.report;
      setAnalysisError('');
      setAnalysisLoading(false);
      setSaveError('');
      setSavedReportId(saved.id);
      setSelectedPath(saved.targetFile);
      setAnalysisData({
        status: 'ok',
        repository: saved.repository,
        branch: saved.branch,
        targetFile: saved.targetFile,
        impact: saved.impact,
        graph: saved.graph,
        diagnostics: saved.diagnostics,
        completeness: saved.completeness,
        warnings: saved.warnings,
        savedReportId: saved.id,
        savedAt: saved.createdAt,
        cached: false,
      });
      setActiveView('analysis');
    } catch (err) {
      if (isRequestCanceled(err) || reportRequestIdRef.current !== requestId) {
        return;
      }
      setSavedReportsError(
        extractApiErrorMessage(err, 'Unable to open saved report from MongoDB.')
      );
    } finally {
      if (reportRequestIdRef.current === requestId) {
        setOpeningReportId(null);
      }
    }
  };

  const handleDeleteSavedReport = async (reportId) => {
    setDeletingReportId(reportId);
    setSavedReportsError('');

    try {
      await deleteSavedReportById(reportId);
      setSavedReports((prev) => prev.filter((item) => item.id !== reportId));
      if (savedReportId === reportId) {
        setSavedReportId(null);
      }
      if (analysisData?.savedReportId === reportId) {
        setAnalysisData((prev) =>
          prev ? { ...prev, savedReportId: null, savedAt: null } : prev
        );
      }
    } catch (err) {
      setSavedReportsError(
        extractApiErrorMessage(err, 'Unable to delete saved report.')
      );
    } finally {
      setDeletingReportId(null);
    }
  };

  const selectedEntry = useMemo(
    () =>
      repoData?.tree?.files?.find((file) => file.path === selectedPath) || null,
    [repoData, selectedPath]
  );

  return (
    <div className="app-shell">
      <Sidebar
        activeView={activeView}
        onSelectView={(viewId) => {
          setActiveView(viewId);
          if (viewId === 'reports') {
            loadSavedReports();
          }
        }}
        repoData={repoData}
        analysisData={analysisData}
        savedReportsCount={savedReports.length}
        health={health}
        healthLoading={healthLoading}
        healthError={healthError}
        onRefreshHealth={loadHealth}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="app-main-frame">
        <TopNav
          activeView={activeView}
          repoData={repoData}
          health={health}
          healthLoading={healthLoading}
          onToggleMobileNav={() => setMobileNavOpen((prev) => !prev)}
          onSelectView={setActiveView}
        />

        <main className="workspace-content">
          {activeView === 'overview' ? (
            <div className="view-stack">
              <div className="view-header-row">
                <div>
                  <h1 className="view-title">Repository Workspace Overview</h1>
                  <p className="view-subtitle">
                    Connect a public GitHub JavaScript or TypeScript repository to
                    browse source code and trace change impact.
                  </p>
                </div>
              </div>

              <RepoSearchForm
                onInspect={handleInspectRepository}
                loading={inspectLoading}
                error={inspectError}
              />

              {repoData ? (
                <div className="card overview-active-repo">
                  <div className="overview-active-head">
                    <div>
                      <span className="status-label">Active Repository</span>
                      <h3 className="overview-repo-title">
                        {repoData.repository.fullName}
                      </h3>
                      <p className="overview-repo-desc">
                        Branch <code>{repoData.repository.defaultBranch}</code> ·{' '}
                        {repoData.tree.supportedFileCount.toLocaleString()} JS/TS
                        files indexed
                      </p>
                    </div>
                    <div className="overview-active-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setActiveView('explorer')}
                      >
                        Open Repository Explorer
                      </button>
                      {analysisData || analysisLoading ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setActiveView('analysis')}
                        >
                          View Impact Analysis
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="workflow-steps-grid">
                <div className="card workflow-step-card">
                  <span className="step-index">01</span>
                  <h3>Inspect Repository</h3>
                  <p>
                    Validates public GitHub URLs on the backend and fetches the
                    filtered JS, JSX, TS, and TSX tree.
                  </p>
                </div>
                <div className="card workflow-step-card">
                  <span className="step-index">02</span>
                  <h3>Explore Source IDE</h3>
                  <p>
                    Browse folders, inspect syntax-highlighted code, and check
                    file metadata in a three-panel editor view.
                  </p>
                </div>
                <div className="card workflow-step-card">
                  <span className="step-index">03</span>
                  <h3>Trace Blast Radius</h3>
                  <p>
                    Parses AST imports with Babel to compute direct and transitive
                    dependents and export JSON reports.
                  </p>
                </div>
              </div>

              <SystemStatusCard
                health={health}
                loading={healthLoading}
                error={healthError}
                onRefresh={loadHealth}
              />
            </div>
          ) : null}

          {activeView === 'explorer' ? (
            <div className="view-stack">
              {!repoData ? (
                <div className="card empty-workspace-card">
                  <h2>No repository loaded</h2>
                  <p>
                    Load a public GitHub repository from Overview to open the
                    three-panel IDE explorer.
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setActiveView('overview')}
                  >
                    Go to Overview
                  </button>
                </div>
              ) : (
                <>
                  <RepoInfoBanner
                    repository={repoData.repository}
                    tree={repoData.tree}
                    rateLimit={repoData.rateLimit}
                    health={health}
                  />

                  <div className="ide-three-panel">
                    <FileExplorer
                      files={repoData.tree.files}
                      selectedPath={selectedPath}
                      onSelectFile={handleSelectFile}
                    />

                    <CodeViewer
                      selectedPath={selectedPath}
                      fileData={fileData}
                      loading={fileLoading}
                      error={fileError}
                      onAnalyzeImpact={handleAnalyzeImpact}
                      analysisLoading={analysisLoading}
                    />

                    <FileInspectorSidebar
                      repository={repoData.repository}
                      selectedPath={selectedPath}
                      selectedEntry={selectedEntry}
                      fileData={fileData}
                      analysisData={analysisData}
                      analysisLoading={analysisLoading}
                      onAnalyzeImpact={handleAnalyzeImpact}
                      onOpenImpactView={() => setActiveView('analysis')}
                    />
                  </div>
                </>
              )}
            </div>
          ) : null}

          {activeView === 'analysis' ? (
            <div className="view-stack">
              {analysisLoading || analysisError || analysisData ? (
                <ImpactSummaryPanel
                  selectedPath={selectedPath || analysisData?.targetFile || ''}
                  analysisData={analysisData}
                  repository={repoData?.repository || analysisData?.repository}
                  loading={analysisLoading}
                  error={analysisError}
                  onRetry={() => handleAnalyzeImpact(selectedPath)}
                  onSaveReport={handleSaveReport}
                  saveLoading={saveLoading}
                  saveError={saveError}
                  savedReportId={savedReportId}
                  onSelectFilePath={handleSelectFilePath}
                >
                  <DependencyGraphView
                    impact={analysisData?.impact}
                    graph={analysisData?.graph}
                    onSelectFilePath={handleSelectFilePath}
                  />
                </ImpactSummaryPanel>
              ) : !repoData ? (
                <div className="card empty-workspace-card">
                  <h2>No repository loaded</h2>
                  <p>
                    Inspect a public GitHub repository or open a previously saved
                    report from MongoDB.
                  </p>
                  <div className="empty-workspace-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setActiveView('overview')}
                    >
                      Go to Overview
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setActiveView('reports');
                        loadSavedReports();
                      }}
                    >
                      View Saved Reports
                    </button>
                  </div>
                </div>
              ) : (
                <div className="card empty-workspace-card">
                  <h2>No impact analysis run yet</h2>
                  <p>
                    {selectedPath ? (
                      <>
                        Ready to trace dependencies for{' '}
                        <code>{selectedPath}</code> in{' '}
                        <strong>{repoData.repository.fullName}</strong>.
                      </>
                    ) : (
                      'Select a JS/TS file in Repository Explorer and click Analyze Impact.'
                    )}
                  </p>
                  <div className="empty-workspace-actions">
                    {selectedPath ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => handleAnalyzeImpact(selectedPath)}
                      >
                        Analyze {selectedPath}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setActiveView('explorer')}
                    >
                      Open Repository Explorer
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {activeView === 'reports' ? (
            <div className="view-stack">
              <SavedReportsPanel
                reports={savedReports}
                loading={savedReportsLoading}
                error={savedReportsError}
                openingReportId={openingReportId}
                deletingReportId={deletingReportId}
                onRefresh={loadSavedReports}
                onOpenReport={handleOpenSavedReport}
                onDeleteReport={handleDeleteSavedReport}
                onGoToOverview={() => setActiveView('overview')}
              />
            </div>
          ) : null}
        </main>
      </div>
    </div>
  );
}

export default HomePage;
