import mongoose from 'mongoose';

const impactReportSchema = new mongoose.Schema(
  {
    repository: {
      owner: { type: String, required: true, trim: true },
      repo: { type: String, required: true, trim: true },
      fullName: { type: String, required: true, trim: true },
      htmlUrl: { type: String, default: '' },
      defaultBranch: { type: String, default: '' },
    },
    branch: {
      type: String,
      required: true,
      trim: true,
    },
    targetFile: {
      type: String,
      required: true,
      trim: true,
    },
    summary: {
      exists: { type: Boolean, default: true },
      totalAffectedCount: { type: Number, required: true, min: 0 },
      directDependentCount: { type: Number, required: true, min: 0 },
      transitiveDependentCount: { type: Number, required: true, min: 0 },
      directDependencyCount: { type: Number, default: 0, min: 0 },
      maxDepth: { type: Number, required: true, min: 0 },
      nodeCount: { type: Number, default: 0, min: 0 },
      edgeCount: { type: Number, default: 0, min: 0 },
      cycleCount: { type: Number, default: 0, min: 0 },
    },
    impact: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    graph: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    diagnostics: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
    completeness: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
    warnings: {
      type: [String],
      default: () => [],
    },
  },
  {
    timestamps: true,
  }
);

impactReportSchema.index({ createdAt: -1 });
impactReportSchema.index({ 'repository.fullName': 1, createdAt: -1 });

const ImpactReport = mongoose.model('ImpactReport', impactReportSchema);

export default ImpactReport;
