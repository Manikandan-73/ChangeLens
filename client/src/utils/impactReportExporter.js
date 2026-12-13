/**
 * Builds a downloadable JSON impact report from the analysis response that is
 * already displayed in the UI. Nothing is generated or hardcoded here: every
 * field is read from the actual `analysisData` (POST /api/analysis response)
 * and `repoData` (POST /api/repos/inspect response) objects.
 */

const REPORT_FORMAT = 'changelens-impact-report';
const REPORT_VERSION = 1;

/**
 * Returns true when a completed analysis result is available to export.
 * Mirrors the panel's own guard: the panel only renders results when
 * `analysisData.impact` exists, so the export button is only offered then.
 */
export const canExportImpactReport = (analysisData) =>
  Boolean(analysisData?.impact);

/**
 * Removes characters that are unsafe or awkward in file names and falls back
 * to a generic name when nothing usable remains.
 */
const sanitizeFileNamePart = (value, fallback) => {
  if (typeof value !== 'string') return fallback;

  const sanitized = value
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return sanitized || fallback;
};

/**
 * Derives a filesystem-safe download name such as
 * `changelens-facebook-react-src-utils-format-ts.json` from the repository
 * and the analyzed target file.
 */
export const buildImpactReportFileName = (repository, targetFile) => {
  const repoPart = sanitizeFileNamePart(
    repository?.fullName || repository?.repo,
    'repository'
  );
  const filePart = sanitizeFileNamePart(
    typeof targetFile === 'string' ? targetFile.replace(/\//g, '-') : '',
    'target-file'
  );

  return `changelens-${repoPart}-${filePart}.json`;
};

/**
 * Assembles the export document from the live analysis response.
 * Nested sections are carried over from the response as-is; the summary block
 * mirrors the metrics shown in the Impact Summary UI.
 */
export const buildImpactReport = ({ analysisData, repository, exportedAt } = {}) => {
  if (!canExportImpactReport(analysisData)) {
    return null;
  }

  const impact = analysisData.impact;
  const exportedAtDate =
    exportedAt instanceof Date ? exportedAt : new Date(exportedAt || Date.now());

  return {
    report: {
      format: REPORT_FORMAT,
      version: REPORT_VERSION,
      exportedAt: exportedAtDate.toISOString(),
      application: 'ChangeLens – GitHub Code Change Impact Analyzer',
    },
    repository: repository ?? analysisData.repository ?? null,
    branch: analysisData.branch ?? repository?.defaultBranch ?? null,
    targetFile: analysisData.targetFile ?? impact.targetFile ?? null,
    summary: {
      exists: impact.exists ?? null,
      totalAffectedCount: impact.totalAffectedCount ?? 0,
      directDependentCount: impact.directDependents?.length ?? 0,
      transitiveDependentCount: impact.transitiveDependents?.length ?? 0,
      directDependencyCount: impact.directDependencies?.length ?? 0,
      maxDepth: impact.maxDepth ?? 0,
    },
    impact,
    graph: analysisData.graph ?? null,
    diagnostics: analysisData.diagnostics ?? null,
    completeness: analysisData.completeness ?? null,
    warnings: analysisData.warnings ?? [],
    rateLimit: analysisData.rateLimit ?? null,
    cached: analysisData.cached ?? null,
  };
};

/**
 * Serializes the report as pretty-printed JSON (2-space indent).
 */
export const serializeImpactReport = (report) => JSON.stringify(report, null, 2);

/**
 * Triggers a browser download of the report as a `.json` file.
 * Returns the file name used, or null when there is nothing to export.
 */
export const downloadImpactReport = ({
  analysisData,
  repository,
  exportedAt,
  documentRef = typeof document !== 'undefined' ? document : undefined,
  urlRef = typeof URL !== 'undefined' ? URL : undefined,
} = {}) => {
  const report = buildImpactReport({ analysisData, repository, exportedAt });

  if (!report || !documentRef || !urlRef) {
    return null;
  }

  const fileName = buildImpactReportFileName(
    report.repository,
    report.targetFile
  );
  const blob = new Blob([serializeImpactReport(report)], {
    type: 'application/json;charset=utf-8',
  });
  const objectUrl = urlRef.createObjectURL(blob);

  try {
    const link = documentRef.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    documentRef.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    urlRef.revokeObjectURL(objectUrl);
  }

  return fileName;
};
