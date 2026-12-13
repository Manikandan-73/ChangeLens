import { useCallback, useEffect, useRef, useState } from 'react';
import CodeViewer from '../components/CodeViewer.jsx';
import DependencyGraphView from '../components/DependencyGraphView.jsx';
import FileExplorer from '../components/FileExplorer.jsx';
import Header from '../components/Header.jsx';
import ImpactSummaryPanel from '../components/ImpactSummaryPanel.jsx';
import RepoInfoBanner from '../components/RepoInfoBanner.jsx';
import RepoSearchForm from '../components/RepoSearchForm.jsx';
import SystemStatusCard from '../components/SystemStatusCard.jsx';
import {
  analyzeFileImpact,
  fetchHealthStatus,
  fetchRepositoryFile,
  inspectRepository,
  isRequestCanceled,
} from '../services/api.js';

/**
 * Extracts a clear user-facing error message from an Axios failure.
 */
const extractApiErrorMessage = (err, fallback) =>
  err.response?.data?.message || err.message || fallback;

/**
 * Main application page coordinating repository inspection, file tree exploration,
 * on-demand source viewing, reverse impact analysis, and backend health checks.
 */
function HomePage() {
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

  // Monotonic request IDs + AbortControllers guard against out-of-order responses
  // across repository switches, file switches, and impact analysis runs.
  const inspectRequestIdRef = useRef(0);
  const fileRequestIdRef = useRef(0);
  const analysisRequestIdRef = useRef(0);
  const inspectAbortRef = useRef(null);
  const fileAbortRef = useRef(null);
  const analysisAbortRef = useRef(null);

  // Bounded client-side caches avoid redundant API calls within the session.
  const fileCacheRef = useRef(new Map());
  const analysisCacheRef = useRef(new Map());

  useEffect(() => {
    return () => {
      inspectAbortRef.current?.abort();
      fileAbortRef.current?.abort();
      analysisAbortRef.current?.abort();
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

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  const resetAnalysisState = () => {
    analysisAbortRef.current?.abort();
    analysisAbortRef.current = null;
    analysisRequestIdRef.current += 1;
    setAnalysisLoading(false);
    setAnalysisError('');
    setAnalysisData(null);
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
    const matched = repoData?.tree?.files?.find(
      (file) => file.path === targetPath
    );
    if (matched) {
      handleSelectFile(matched);
    } else if (targetPath) {
      handleSelectFile({ path: targetPath, isTooLarge: false });
    }
  };

  const handleAnalyzeImpact = async (targetPath = selectedPath) => {
    if (!repoData?.repository || !targetPath) return;

    analysisAbortRef.current?.abort();

    const activeInspectId = inspectRequestIdRef.current;
    const activeFileId = fileRequestIdRef.current;
    const analysisRequestId = analysisRequestIdRef.current + 1;
    analysisRequestIdRef.current = analysisRequestId;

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

  return (
    <div className="page-shell">
      <Header />

      <main className="container main-content">
        <section className="hero">
          <p className="eyebrow">MERN Architecture · Dependency Impact Engine</p>
          <h1>Understand the blast radius of every code change.</h1>
          <p className="hero-description">
            <strong>ChangeLens – GitHub Code Change Impact Analyzer</strong> inspects
            public GitHub repositories, parses JavaScript and TypeScript AST
            imports, and traces direct and transitive dependents when a source
            file changes.
          </p>
        </section>

        <RepoSearchForm
          onInspect={handleInspectRepository}
          loading={inspectLoading}
          error={inspectError}
        />

        {repoData ? (
          <>
            <RepoInfoBanner
              repository={repoData.repository}
              tree={repoData.tree}
              rateLimit={repoData.rateLimit}
            />

            <div className="workspace-grid">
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
            </div>

            <ImpactSummaryPanel
              selectedPath={selectedPath}
              analysisData={analysisData}
              repository={repoData.repository}
              loading={analysisLoading}
              error={analysisError}
              onRetry={() => handleAnalyzeImpact(selectedPath)}
              onSelectFilePath={handleSelectFilePath}
            >
              <DependencyGraphView
                impact={analysisData?.impact}
                graph={analysisData?.graph}
                onSelectFilePath={handleSelectFilePath}
              />
            </ImpactSummaryPanel>
          </>
        ) : null}

        <SystemStatusCard
          health={health}
          loading={healthLoading}
          error={healthError}
          onRefresh={loadHealth}
        />
      </main>

      <footer className="site-footer">
        <div className="container">
          <p>ChangeLens · Phase 3 Dependency Impact Analysis</p>
        </div>
      </footer>
    </div>
  );
}

export default HomePage;
