# ChangeLens Architecture

This document explains the technical architecture of **ChangeLens** based strictly on the implemented source code in `client/` and `server/`.

---

## 1. High-Level System Architecture

ChangeLens follows a decoupled **client–server MERN architecture**:

- **Frontend (`client/`):** A React 19 + Vite single-page application styled with plain CSS (`client/src/styles/global.css`). It communicates with the backend exclusively through a centralized Axios client (`client/src/services/api.js`) configured via `VITE_API_URL`.
- **Backend (`server/`):** A Node.js + Express 4 REST API organized into routes (`src/routes/`), controllers (`src/controllers/`), services (`src/services/`), utilities (`src/utils/`), middleware (`src/middleware/`), and database configuration (`src/config/`).

### Why the Backend Proxies All GitHub Requests
1. **Credential Isolation:** If an optional `GITHUB_TOKEN` is configured in `server/.env`, it stays on the server inside `buildAuthHeaders()` (`githubService.js`) and is never bundled into React or exposed to browser DevTools.
2. **SSRF & Input Defense:** User-supplied URLs and paths are validated server-side before any outbound GitHub request is constructed.
3. **Shared Analysis Pipeline:** Fetching files on the backend allows `repoAnalysisService.js` to feed source strings straight into `@babel/parser` and build the dependency graph without shipping hundreds of raw files to the browser first.

### Architecture Diagram

```mermaid
flowchart LR
    UI["React Frontend (HomePage.jsx + SavedReportsPanel.jsx)"]
    API["Express Backend (Routes & Controllers)"]
    GHService["GitHub Service (githubService.js)"]
    GHAPI["GitHub REST API"]
    Orch["Analysis Orchestrator (repoAnalysisService.js)"]
    Babel["Babel AST Extractor (astDependencyExtractor.js)"]
    Resolver["Module Path Resolver (modulePathResolver.js)"]
    Graph["Dependency Graph (dependencyGraph.js)"]
    Impact["Reverse Impact Analysis (BFS) & JSON Export"]
    ReportSvc["Report Service (reportService.js)"]
    MongoDB["MongoDB (ImpactReport Model)"]

    UI -->|"HTTP / Axios"| API
    API -->|"Inspect / File"| GHService
    API -->|"POST /api/analysis"| Orch
    API -->|"GET / POST / DELETE /api/reports"| ReportSvc
    ReportSvc <-->|"Mongoose CRUD"| MongoDB
    GHService <-->|"HTTPS (Metadata, Tree, Contents)"| GHAPI
    Orch -->|"Fetch Tree & Sources"| GHService
    Orch -->|"Source Code"| Babel
    Babel -->|"Import / Export Specifiers"| Resolver
    Resolver -->|"Resolved Repo Paths"| Graph
    Graph -->|"Reverse Edges (BFS)"| Impact
    Impact -->|"Impact, Graph, Diagnostics, Warnings"| UI
```

---

## 2. Backend Layers & Request Lifecycle

In [server/src/app.js](../server/src/app.js):
1. `cors` restricts cross-origin access to `process.env.CLIENT_URL || 'http://localhost:5173'`.
2. `express.json({ limit: '2mb' })` parses incoming JSON payloads (supporting larger saved dependency graphs).
3. Routes mount cleanly by domain:
   - `/api/health` → [healthRoutes.js](../server/src/routes/healthRoutes.js)
   - `/api/repos` → [repoRoutes.js](../server/src/routes/repoRoutes.js)
   - `/api/analysis` → [analysisRoutes.js](../server/src/routes/analysisRoutes.js)
   - `/api/reports` → [reportRoutes.js](../server/src/routes/reportRoutes.js)
4. Unmatched routes hit [notFound.js](../server/src/middleware/notFound.js), which creates a `404` `Error` and forwards it to [errorHandler.js](../server/src/middleware/errorHandler.js). All operational errors use [AppError.js](../server/src/utils/AppError.js) (`statusCode`, `code`, `message`).

---

## 3. GitHub Repository Integration & Source Retrieval

Implemented in [githubUrlValidator.js](../server/src/utils/githubUrlValidator.js) and [githubService.js](../server/src/services/githubService.js):

1. **SSRF & Path Validation:**
   - `parseGitHubRepoUrl` parses the input with Node's `URL`, enforces `https:` and an allowlist of `github.com` / `www.github.com`, rejects ports/credentials/extra segments, and validates `owner` and `repo` regexes. Outbound Axios calls reconstruct `https://api.github.com/repos/...` from validated identifiers rather than requesting the raw user string.
   - `validateRepoFilePath` and `validateGitRef` protect `GET /api/repos/file` and `POST /api/analysis` against `..` traversal, backslashes, null bytes, and query/fragment injection.
2. **Public-Only Visibility Enforcement:**
   - `assertPublicRepoMetadata` checks `data.private` and throws `404 REPO_NOT_FOUND` (identical to missing repositories) to prevent private repository enumeration.
   - `ensurePublicRepository` verifies public visibility before both tree retrieval and single-file `/contents` reads, reusing a bounded 5-minute `publicRepoCache` so normal UI browsing costs zero extra GitHub API calls.
3. **Efficient Tree & File Retrieval:**
   - `fetchRepoMetadata` fetches `GET /repos/{owner}/{repo}` to obtain `default_branch` and repo stats.
   - `fetchFilteredRepoTree` calls `GET /repos/{owner}/{repo}/git/trees/{branch}?recursive=1` (1 API call for the whole tree), filters `type === 'blob'` entries to `.js`, `.jsx`, `.ts`, `.tsx` (excluding `.d.ts` and `node_modules`, `dist`, `build`, `.next`, `.nuxt`, `coverage`, `.git`, `out`, `vendor`), flags files `> 500 KB` (`isTooLarge`), and caps the explorer list at `2,000` files (`MAX_RETURNED_FILES`).
   - `fetchFileContent` fetches `GET /repos/{owner}/{repo}/contents/{encodedPath}?ref={branch}` on demand, enforces `500 KB` (`413 FILE_TOO_LARGE`) and null-byte binary checks (`415 BINARY_FILE`) in `decodeGitHubFilePayload`, and decodes Base64 to UTF-8.
4. **Short-TTL Caching & Rate Limits:**
   - `ttlCache.js` provides bounded in-memory caches (`repoInspectCache`: 3 min / 25 repos; `fileContentCache`: 3 min / 100 files).
   - `extractRateLimit` reads `x-ratelimit-limit`, `x-ratelimit-remaining`, and `x-ratelimit-reset`, flagging `isLowQuota` when `remaining <= 10`, and translates `403`/`429` rate-limit failures into `429 RATE_LIMITED`.

---

## 4. Static Dependency Analysis Pipeline

All core analysis modules in `server/src/services/analysis/` are pure and decoupled from Express, MongoDB, and GitHub HTTP calls:

### 4.1 Babel AST Dependency Extraction (`astDependencyExtractor.js`)
- Selects `@babel/parser` plugins by file extension (`getBabelPluginsForFile`):
  - `.js`, `.jsx` → `['jsx']`
  - `.ts` → `['typescript']` *(JSX intentionally omitted so `<Type>` assertions do not conflict with JSX)*
  - `.tsx` → `['typescript', 'jsx']`
- Parses with `sourceType: 'unambiguous'` and `errorRecovery: true`.
- Uses a lightweight recursive `walkAst` visitor (avoiding `@babel/traverse` overhead) to extract:
  - `ImportDeclaration` (`esm-import`, tracking `value` vs `type`)
  - `ExportNamedDeclaration` & `ExportAllDeclaration` (both re-exports and declared export names)
  - `ExportDefaultDeclaration`
  - `TSImportEqualsDeclaration` (`ts-import-equals`)
  - Static `ImportExpression` / `import()` (`dynamic-import`) and static `require()` (`commonjs-require`)
- Non-literal dynamic imports (e.g., `require(variable)`) are counted in `skippedDynamicCount`; fatal or recovered syntax issues are returned in `parseErrors` without aborting repository analysis.

### 4.2 Relative Module Path Resolution (`modulePathResolver.js`)
- Builds a `Set<string>` of POSIX repo-relative file paths (`createRepoFileSet`) for $O(1)$ lookups.
- `resolveImportPath(fromFilePath, specifier, knownFiles)` classifies each specifier cleanly:
  1. Strips Vite/Webpack `?query` and `#hash` suffixes.
  2. Non-relative bare specifiers (`react`, `@babel/parser`, `lodash/debounce`, `node:fs`) → `status: 'external'`.
  3. Rejects backslashes, null bytes, absolute OS paths, and `..` segments that pop above the repository root (`ESCAPES_REPO_ROOT`).
  4. Checks exact match → static asset extensions (`.css`, `.svg`, `.png`, `.json`, etc. → `status: 'asset'`) → TypeScript `.js`/`.jsx` → `.ts`/`.tsx` remapping (`ts-extension-remap`) → extension append (`.js`, `.jsx`, `.ts`, `.tsx`) → directory `index.*` resolution → `status: 'unresolved'` (`FILE_NOT_FOUND`).
  5. Reports `ambiguous: true` with `candidates` when multiple matching targets exist.

### 4.3 Dependency Graph & Reverse Impact (`dependencyGraph.js`)
- Directed edge convention: **`A → B` means file `A` imports (depends on) file `B`**. Reverse traversal follows reverse edges (`B ← A`) starting from the selected target file to identify every direct and transitive file that depends on it.
- `buildDependencyGraph(resolvedFiles, knownFiles)` constructs:
  - `dependencies`: forward `Map<string, Set<string>>` (`importer -> dependencies`, i.e., `A → B`)
  - `dependents`: reverse `Map<string, Set<string>>` (`dependency -> importers`, used to walk from a changed file `B` back to all files `A` that depend on it)
  - `nodes`: `Set<string>` containing only internal repository source files (never external packages or static assets).
  - `selfImports`: `Set<string>` tracking `A -> A` without polluting reverse impact.
- `getTransitiveDependents(graph, targetFilePath)` runs **Breadth-First Search (BFS)** over `graph.dependents` with a `visited` set:
  - Guarantees shortest impact distance (`depth: 1` for direct dependents, `depth: 2+` for transitive dependents) and records `via` (the file through which impact propagates).
  - Terminates safely when circular dependencies exist.
- `detectCircularDependencies(graph)` runs 3-color DFS (`unvisited`, `visiting`, `completed`) to report normalized cycles.
- `serializeDependencyGraph(graph)` converts `Map`/`Set` structures into JSON-serializable `{ nodes, edges, forward, reverse, cycles, stats }`.

### 4.4 Orchestrator (`repoAnalysisService.js`)
- Validates `owner`/`repo` (or `repoUrl`), `branch`, and `targetFile`.
- Reuses `inspectPublicRepository` when analyzing `defaultBranch`, or fetches the requested branch tree directly.
- **150-File Analysis Cap & Prioritization:** Skips `isTooLarge` (`>500 KB`) files upfront and caps fetched/analyzed files at `DEFAULT_MAX_ANALYZED_FILES = 150` to protect unauthenticated GitHub API rate limits and response latency. When a repository exceeds `150` fetchable files, `selectFilesForAnalysis` ensures `targetFile` is prioritized into the batch, marks `analysisBatchCapped: true`, and records omitted files under `diagnostics.skippedFiles` with reason `ANALYSIS_FILE_CAP`.
- Fetches sources with bounded concurrency (`runWithConcurrency(..., 5)`), stops remaining fetches immediately if `429 RATE_LIMITED` occurs mid-batch, avoids caching rate-limited runs, isolates per-request state so concurrent users never collide, and caches completed branch snapshots (`analysisSnapshotCache`, 3 min TTL / max 15 repos, with `inFlightSnapshots` deduplication).
- **Completeness & Warnings Reporting:** Clearly distinguishes complete from partial runs via `completeness` (`isComplete`, `treeTruncated`, `fileListTruncated`, `analysisBatchCapped`, `rateLimitHit`, `totalSupportedFiles`, `analyzedFileCount`, `skippedFileCount`, `fetchFailureCount`, `parseErrorFileCount`) alongside human-readable messages in `warnings` whenever the tree is truncated, the 150-file cap is hit, files are skipped (`>500 KB` or `429`), fetches fail, or Babel syntax errors occur.

---

## 5. Frontend Workspace, Diagnostics, Saved Reports & JSON Export

- **Workspace Views ([HomePage.jsx](../client/src/pages/HomePage.jsx)):**
  - **Overview:** `RepoSearchForm`, active repository quick-links, 3-step summary, and `SystemStatusCard`.
  - **Repository Explorer:** `RepoInfoBanner` + three-panel IDE (`FileExplorer` | dark syntax-highlighted `CodeViewer` via `syntaxHighlight.js` | `FileInspectorSidebar`).
  - **Impact Analysis:** [ImpactSummaryPanel.jsx](../client/src/components/ImpactSummaryPanel.jsx) with **Save Report** (`POST /api/reports`) and **Export JSON Report** actions, 4 KPI cards, layered SVG ego-graph ([egoGraphLayout.js](../client/src/utils/egoGraphLayout.js) + [DependencyGraphView.jsx](../client/src/components/DependencyGraphView.jsx)), clickable affected-files breakdown, and an expandable **Diagnostics & Quality Signals** panel (unresolved imports, parse errors, circular dependencies, skipped/failed files, and warnings).
  - **Saved Reports ([SavedReportsPanel.jsx](../client/src/components/SavedReportsPanel.jsx)):** Lists persisted MongoDB reports (`GET /api/reports`), displays repository, branch, target file, affected count, max depth, and timestamp, and lets the user **Open Report** (`GET /api/reports/:id`) directly back into the Impact Analysis workspace or **Delete** (`DELETE /api/reports/:id`) a saved snapshot.
- **Concurrency & Caching:** Separate `AbortController` refs and monotonic request IDs (`inspectRequestIdRef`, `fileRequestIdRef`, `analysisRequestIdRef`) prevent stale responses from overwriting newer selections, paired with bounded session caches (`fileCacheRef`, `analysisCacheRef`).
- **JSON Report Export ([impactReportExporter.js](../client/src/utils/impactReportExporter.js)):** Assembles a structured `changelens-impact-report` (`version: 1`) directly from live `analysisData` and `repository` state—with summary counts, `impact`, `graph`, `diagnostics`, `completeness`, `warnings`, and `rateLimit`—and triggers a browser Blob download (`changelens-<repo>-<file>.json`).

---

## 6. MongoDB Connectivity & Saved Report Persistence

- **Connection & Health Monitoring:** Implemented in [server/src/config/db.js](../server/src/config/db.js) and surfaced by [healthController.js](../server/src/controllers/healthController.js):
  - `connectDatabase()` connects Mongoose to `process.env.MONGODB_URI` on startup (`server.js`) and attaches `connected`, `error`, and `disconnected` lifecycle listeners.
  - Connection failures are caught gracefully so repository exploration and static analysis remain usable even if MongoDB is unavailable.
  - `GET /api/health` exposes `database: { configured, status, readyState }`, displayed live in the sidebar **System Status** footer and Overview `SystemStatusCard`.
- **Saved Reports Data Model ([ImpactReport.js](../server/src/models/ImpactReport.js)):**
  - Stores `repository` (`owner`, `repo`, `fullName`, `htmlUrl`, `defaultBranch`), `branch`, `targetFile`, `summary` (`exists`, `totalAffectedCount`, `directDependentCount`, `transitiveDependentCount`, `directDependencyCount`, `maxDepth`, `nodeCount`, `edgeCount`, `cycleCount`), `impact`, `graph`, `diagnostics`, `completeness`, and `warnings` with Mongoose `timestamps: true`.
  - Uses indexes `{ createdAt: -1 }` and `{ 'repository.fullName': 1, createdAt: -1 }` for fast newest-first listing and repository filtering.
- **Persistence Service, Controller & Routes:**
  - [reportService.js](../server/src/services/reportService.js) enforces live MongoDB connectivity (`503 DATABASE_UNAVAILABLE` when `readyState !== 1`), validates and normalizes incoming analysis snapshots, computes `summary` server-side, and implements `createSavedReport`, `listSavedReports` (default limit `30`, max `100`, projecting out heavy `graph` and `diagnostics` fields for fast list loading), `getSavedReportById` (`400 INVALID_REPORT_ID`, `404 REPORT_NOT_FOUND`), and `deleteSavedReport`.
  - [reportController.js](../server/src/controllers/reportController.js) and [reportRoutes.js](../server/src/routes/reportRoutes.js) expose `POST /api/reports`, `GET /api/reports`, `GET /api/reports/:id`, and `DELETE /api/reports/:id`.
- **Retrieval After a Backend Restart:**
  - Unlike [ttlCache.js](../server/src/utils/ttlCache.js) (which lives strictly in Node.js process memory and clears on restart), saved reports are written to MongoDB.
  - After the Express server restarts and reconnects via `connectDatabase()`, `SavedReportsPanel.jsx` calls `GET /api/reports` to fetch report metadata from MongoDB. Selecting **Open Report** fetches the full document via `GET /api/reports/:id` and hydrates `analysisData` and `repository` in `HomePage.jsx` so the complete KPI summary, dependency graph, diagnostics, and warnings render without re-querying GitHub.

---

## 7. Limitations and Current Scope

- **JavaScript & TypeScript Source Scope Only:** Only `.js`, `.jsx`, `.ts`, and `.tsx` source files are inspected and analyzed (`.d.ts` declarations, stylesheets, images, JSON files, and other languages are excluded from the dependency graph; static assets are classified separately as `asset` diagnostics).
- **Static Analysis Limitations:** Dependency extraction relies solely on static `@babel/parser` AST inspection. Runtime-only dependency injection, conditional execution paths, monkey-patching, and symbol-level tree shaking (barrel-file unused export pruning) are not evaluated.
- **Unresolved Dynamic Imports & Non-Relative Aliases:** Non-literal dynamic calls (such as `require(variable)` or template literals with interpolated expressions) cannot be statically resolved and are counted in `skippedDynamicCount`. Non-relative custom aliases (e.g., `tsconfig.json` `paths` like `@/utils/*` or Webpack aliases) are classified as external/unresolved rather than mapped to local files.
- **GitHub API Rate Limits & Analysis Caps:** Without a `GITHUB_TOKEN`, GitHub restricts REST API calls to 60 requests/hour per IP (5,000 requests/hour with an optional public-repo token). To keep analysis practical and responsive, the explorer tree is capped at `2,000` files (`MAX_RETURNED_FILES`), individual source files are capped at `500 KB` (`MAX_FILE_SIZE_BYTES`), and automated impact analysis is capped at `150` files per run (`DEFAULT_MAX_ANALYZED_FILES`). Very large repositories may also have their recursive tree truncated by GitHub (`treeTruncated: true`).
- **Single-Workspace Report Scope & In-Memory Live Caches:** Saved impact reports are persisted in MongoDB without user authentication or multi-tenant access controls, and intermediate GitHub repository trees and file contents remain cached in short-TTL server memory (`ttlCache.js`) rather than MongoDB.
