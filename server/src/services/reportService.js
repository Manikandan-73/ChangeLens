import mongoose from 'mongoose';
import ImpactReport from '../models/ImpactReport.js';
import { AppError } from '../utils/AppError.js';
import {
  validateGitRef,
  validateOwner,
  validateRepoFilePath,
  validateRepoName,
} from '../utils/githubUrlValidator.js';

const DEFAULT_LIST_LIMIT = 30;
const MAX_LIST_LIMIT = 100;

/**
 * Ensures Mongoose has an active MongoDB connection before running persistence queries.
 */
export const ensureDatabaseConnected = () => {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError(
      'MongoDB is not connected. Configure MONGODB_URI and ensure MongoDB is running to save or view reports.',
      503,
      'DATABASE_UNAVAILABLE'
    );
  }
};

/**
 * Validates and normalizes an impact report payload before storing it in MongoDB.
 */
export const validateAndNormalizeReportPayload = (payload = {}) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError(
      'Request body must be a valid impact report object.',
      400,
      'INVALID_REPORT_PAYLOAD'
    );
  }

  const rawRepo = payload.repository || {};
  const owner = validateOwner(rawRepo.owner ?? payload.owner);
  const repo = validateRepoName(rawRepo.repo ?? payload.repo);
  const branchInput =
    payload.branch ?? rawRepo.defaultBranch ?? '';
  const branch = validateGitRef(String(branchInput).trim());

  const targetFileInput = payload.targetFile ?? payload.impact?.targetFile;
  if (
    targetFileInput === undefined ||
    targetFileInput === null ||
    String(targetFileInput).trim() === ''
  ) {
    throw new AppError(
      'targetFile is required to save an impact report.',
      400,
      'MISSING_TARGET_FILE'
    );
  }
  const targetFile = validateRepoFilePath(String(targetFileInput));

  const impact = payload.impact;
  if (
    !impact ||
    typeof impact !== 'object' ||
    !Array.isArray(impact.directDependents) ||
    !Array.isArray(impact.transitiveDependents) ||
    !Array.isArray(impact.affectedFiles) ||
    !Array.isArray(impact.directDependencies)
  ) {
    throw new AppError(
      'Valid impact analysis data is required to save a report.',
      400,
      'INVALID_IMPACT_DATA'
    );
  }

  const graph = payload.graph;
  if (
    !graph ||
    typeof graph !== 'object' ||
    !Array.isArray(graph.nodes) ||
    !Array.isArray(graph.edges)
  ) {
    throw new AppError(
      'Valid dependency graph data is required to save a report.',
      400,
      'INVALID_GRAPH_DATA'
    );
  }

  const diagnostics =
    payload.diagnostics && typeof payload.diagnostics === 'object'
      ? payload.diagnostics
      : {};
  const completeness =
    payload.completeness && typeof payload.completeness === 'object'
      ? payload.completeness
      : {};
  const warnings = Array.isArray(payload.warnings)
    ? payload.warnings.map((item) => String(item))
    : [];

  const fullName =
    typeof rawRepo.fullName === 'string' && rawRepo.fullName.trim()
      ? rawRepo.fullName.trim()
      : `${owner}/${repo}`;

  return {
    repository: {
      owner,
      repo,
      fullName,
      htmlUrl:
        typeof rawRepo.htmlUrl === 'string'
          ? rawRepo.htmlUrl
          : `https://github.com/${owner}/${repo}`,
      defaultBranch:
        typeof rawRepo.defaultBranch === 'string' && rawRepo.defaultBranch.trim()
          ? rawRepo.defaultBranch.trim()
          : branch,
    },
    branch,
    targetFile,
    summary: {
      exists: Boolean(impact.exists ?? true),
      totalAffectedCount: Number(
        impact.totalAffectedCount ?? impact.affectedFiles.length ?? 0
      ),
      directDependentCount: impact.directDependents.length,
      transitiveDependentCount: impact.transitiveDependents.length,
      directDependencyCount: impact.directDependencies.length,
      maxDepth: Number(impact.maxDepth ?? 0),
      nodeCount: Number(graph.stats?.nodeCount ?? graph.nodes.length ?? 0),
      edgeCount: Number(graph.stats?.edgeCount ?? graph.edges.length ?? 0),
      cycleCount: Number(
        graph.stats?.cycleCount ??
          (Array.isArray(graph.cycles) ? graph.cycles.length : 0)
      ),
    },
    impact,
    graph,
    diagnostics,
    completeness,
    warnings,
  };
};

const formatFullReport = (doc) => ({
  id: String(doc._id),
  repository: doc.repository,
  branch: doc.branch,
  targetFile: doc.targetFile,
  summary: doc.summary,
  impact: doc.impact,
  graph: doc.graph,
  diagnostics: doc.diagnostics || {},
  completeness: doc.completeness || {},
  warnings: doc.warnings || [],
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

const formatReportListItem = (doc) => ({
  id: String(doc._id),
  repository: doc.repository,
  branch: doc.branch,
  targetFile: doc.targetFile,
  summary: doc.summary,
  completeness: {
    isComplete: Boolean(doc.completeness?.isComplete),
    analyzedFileCount: doc.completeness?.analyzedFileCount ?? null,
    totalSupportedFiles: doc.completeness?.totalSupportedFiles ?? null,
  },
  warningCount: Array.isArray(doc.warnings) ? doc.warnings.length : 0,
  createdAt: doc.createdAt,
  updatedAt: doc.updatedAt,
});

/**
 * Saves a completed impact analysis report to MongoDB.
 */
export const createSavedReport = async (payload, deps = {}) => {
  const checkDb = deps.ensureConnected || ensureDatabaseConnected;
  const Model = deps.ReportModel || ImpactReport;

  checkDb();
  const normalized = validateAndNormalizeReportPayload(payload);
  const created = await Model.create(normalized);
  const plain = typeof created.toObject === 'function' ? created.toObject() : created;

  return formatFullReport(plain);
};

/**
 * Lists previously saved impact reports sorted newest-first without returning heavy graph blobs.
 */
export const listSavedReports = async ({ limit, repository } = {}, deps = {}) => {
  const checkDb = deps.ensureConnected || ensureDatabaseConnected;
  const Model = deps.ReportModel || ImpactReport;

  checkDb();

  const parsedLimit = Number(limit);
  const safeLimit =
    Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.min(Math.floor(parsedLimit), MAX_LIST_LIMIT)
      : DEFAULT_LIST_LIMIT;

  const filter = {};
  if (typeof repository === 'string' && repository.trim()) {
    filter['repository.fullName'] = repository.trim();
  }

  const docs = await Model.find(filter)
    .select('repository branch targetFile summary completeness warnings createdAt updatedAt')
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .lean();

  return docs.map(formatReportListItem);
};

/**
 * Retrieves a single full saved impact report by MongoDB ObjectId.
 */
export const getSavedReportById = async (reportId, deps = {}) => {
  const checkDb = deps.ensureConnected || ensureDatabaseConnected;
  const Model = deps.ReportModel || ImpactReport;

  checkDb();

  if (typeof reportId !== 'string' || !mongoose.Types.ObjectId.isValid(reportId)) {
    throw new AppError('Invalid saved report ID.', 400, 'INVALID_REPORT_ID');
  }

  const doc = await Model.findById(reportId).lean();
  if (!doc) {
    throw new AppError('Saved report not found.', 404, 'REPORT_NOT_FOUND');
  }

  return formatFullReport(doc);
};

/**
 * Deletes a saved impact report by MongoDB ObjectId.
 */
export const deleteSavedReport = async (reportId, deps = {}) => {
  const checkDb = deps.ensureConnected || ensureDatabaseConnected;
  const Model = deps.ReportModel || ImpactReport;

  checkDb();

  if (typeof reportId !== 'string' || !mongoose.Types.ObjectId.isValid(reportId)) {
    throw new AppError('Invalid saved report ID.', 400, 'INVALID_REPORT_ID');
  }

  const deleted = await Model.findByIdAndDelete(reportId).lean();
  if (!deleted) {
    throw new AppError('Saved report not found.', 404, 'REPORT_NOT_FOUND');
  }

  return { id: String(deleted._id) };
};
