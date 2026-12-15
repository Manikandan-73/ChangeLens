# ChangeLens – GitHub Code Change Impact Analyzer

ChangeLens is a full-stack MERN developer tool that inspects public GitHub repositories, parses JavaScript and TypeScript ASTs with `@babel/parser`, builds a directed module dependency graph, and identifies direct and transitive files affected when a source file changes.

---

## Problem Statement

When modifying a shared utility, hook, or component in an unfamiliar codebase, developers often need to know: *"Which other files in this repository depend on this file?"* Manually searching for imports across folders misses re-exports, CommonJS `require()` calls, TypeScript `.js` → `.ts` extension mappings, and multi-hop (transitive) chains. ChangeLens automates this static dependency analysis directly from a public GitHub repository URL without cloning the repository locally.

---

## Features Currently Implemented

- **Public GitHub Repository Inspection (`POST /api/repos/inspect`):**
  - Validates HTTPS `github.com` / `www.github.com` repository URLs to block arbitrary URL fetching and SSRF.
  - Fetches repository metadata (`owner`, `repo`, `defaultBranch`, `language`, `stars`, `description`) and retrieves the recursive file tree in a single Git Trees API call.
  - Filters supported `.js`, `.jsx`, `.ts`, and `.tsx` source files while excluding `.d.ts` declarations and build/dependency folders (`node_modules`, `dist`, `build`, `.next`, `.nuxt`, `coverage`, `.git`, `out`, `vendor`).
  - Caps explorer tree results at `2,000` files and surfaces clear warnings when GitHub truncates large trees or when API quota is low.
- **Three-Panel Developer IDE Workspace:**
  - **Left Sidebar & Top Bar:** Dark-navy navigation sidebar (**Overview**, **Repository Explorer**, **Impact Analysis**, **Saved Reports**, live **System Status**) and compact top breadcrumb/repository status bar.
  - **File Explorer:** Collapsible folder tree (`Map`-backed $O(N \log N)$ construction), instant path filtering, extension badges, and file size indicators.
  - **Dark Code Viewer:** Line-numbered monospace source viewer with safe token-based JS/TS syntax highlighting, **Copy**, line/line-length rendering guards (`1,500` lines / `2,000` chars per line), `500 KB` preview limit, and binary null-byte detection.
  - **File Inspector Sidebar:** Contextual file metadata (language, directory, size, line count, short Git blob SHA) and quick impact actions.
- **Babel AST Dependency & Reverse Impact Engine (`POST /api/analysis`):**
  - Parses `.js`, `.jsx`, `.ts`, and `.tsx` files with `@babel/parser` (`sourceType: 'unambiguous'`, `errorRecovery: true`, extension-specific plugins).
  - Extracts static ES module imports, re-exports (`export ... from`), CommonJS `require()`, static dynamic `import()`, and TypeScript `import = require(...)`.
  - Resolves relative paths (`.js`/`.jsx`/`.ts`/`.tsx`, `index.*`, parent `../`, TypeScript `.js` → `.ts`/`.tsx`), classifies external packages and static assets separately, and blocks traversal outside the repository root.
  - Builds forward & reverse adjacency maps and runs BFS to calculate **direct dependents (depth 1)**, **transitive dependents (depth 2+)**, shortest impact distance, and `via` propagation paths, plus 3-color DFS circular dependency detection.
  - Fetches repository files with bounded concurrency (`5` workers), halts gracefully on `429 RATE_LIMITED`, and isolates individual fetch or syntax errors into diagnostics.
- **Interactive Impact Visualization & JSON Export:**
  - Displays 4 summary KPI cards, a custom layered SVG ego-graph (**Upstream Imports** → **Selected Source File** → **Direct Dependents** → **Transitive Dependents**), clickable affected-files lists, an expandable diagnostics panel, and **Export JSON Report** download (`changelens-<repo>-<file>.json`).
- **MongoDB Saved Impact Reports (`/api/reports`):**
  - Persists completed impact analysis snapshots (`repository`, `branch`, `targetFile`, `summary`, `impact`, `graph`, `diagnostics`, `completeness`, and `warnings`) in MongoDB via the `ImpactReport` Mongoose model.
  - Allows listing saved reports, reopening any saved report directly into the Impact Analysis graph view without calling GitHub again (including after backend restarts), and deleting old reports.
- **Health & Connectivity Monitoring (`GET /api/health`):**
  - Reports Express API uptime and live Mongoose connection status (`connected`, `disconnected`, `connecting`, `disconnecting`) without crashing if MongoDB is unavailable.

---

## Technology Stack

- **Frontend:** React 19, Vite 6, JavaScript (ES Modules), Plain CSS, Axios
- **Backend:** Node.js (v22 verified), Express.js 4, `@babel/parser`, Axios
- **Database:** MongoDB + Mongoose 8 (`ImpactReport` persistence & live health monitoring)
- **Testing:** Node.js built-in test runner (`node --test`)
- **Version Control:** Git & GitHub

---

## Architecture Overview

ChangeLens uses a decoupled client–server architecture where the **Express backend acts as a secure proxy and analysis engine**:

1. **React SPA (`client/`)** never communicates directly with the GitHub API and never holds a `GITHUB_TOKEN`. All requests go through the central Axios instance (`client/src/services/api.js`) with `AbortController` cancellation and monotonic request-ID guards against out-of-order responses.
2. **Express API (`server/`)** separates HTTP routing (`routes/`), request validation & responses (`controllers/`), external GitHub integration (`services/githubService.js`), MongoDB persistence (`models/ImpactReport.js` & `services/reportService.js`), and pure static analysis (`services/analysis/`).
3. **Pure Analysis Pipeline:** `astDependencyExtractor.js` → `modulePathResolver.js` → `dependencyGraph.js` are completely independent of Express, MongoDB, and network I/O, coordinated by `repoAnalysisService.js`.

For a detailed technical breakdown, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## How the Application Works

1. **Inspect:** Enter a public GitHub URL (e.g., `https://github.com/expressjs/cors`) in **Overview**. The backend validates the URL, checks public visibility, fetches metadata, and retrieves the filtered JS/TS file tree.
2. **Explore:** Browse files in **Repository Explorer** and click any file to fetch and view its syntax-highlighted source code on demand (`GET /api/repos/file`).
3. **Analyze:** Click **Analyze Impact** from the code editor or File Inspector. The backend fetches up to `150` repository source files (5 concurrent workers, reusing caches), parses AST dependencies, resolves relative imports, builds the directed/reverse graph, and runs BFS from the selected file.
4. **Review, Export & Save:** Inspect the layered dependency graph, direct/transitive dependents, expandable diagnostics (unresolved imports, parse errors, cycles, skipped files), download the JSON report via **Export JSON Report**, or click **Save Report** to persist the snapshot in MongoDB and reload it anytime from **Saved Reports**.

---

## Project Folder Structure

```text
ChangeLens/
├── client/
│   ├── src/
│   │   ├── components/
│   │   │   ├── CodeViewer.jsx
│   │   │   ├── DependencyGraphView.jsx
│   │   │   ├── FileExplorer.jsx
│   │   │   ├── FileInspectorSidebar.jsx
│   │   │   ├── Header.jsx
│   │   │   ├── Icons.jsx
│   │   │   ├── ImpactSummaryPanel.jsx
│   │   │   ├── RepoInfoBanner.jsx
│   │   │   ├── RepoSearchForm.jsx
│   │   │   ├── SavedReportsPanel.jsx
│   │   │   ├── Sidebar.jsx
│   │   │   ├── SystemStatusCard.jsx
│   │   │   └── TopNav.jsx
│   │   ├── pages/
│   │   │   └── HomePage.jsx
│   │   ├── services/
│   │   │   └── api.js
│   │   ├── styles/
│   │   │   └── global.css
│   │   ├── utils/
│   │   │   ├── egoGraphLayout.js
│   │   │   ├── impactReportExporter.js
│   │   │   └── syntaxHighlight.js
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── tests/
│   │   ├── api.test.js
│   │   ├── egoGraphLayout.test.js
│   │   ├── impactReportExporter.test.js
│   │   └── syntaxHighlight.test.js
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
│
├── server/
│   ├── src/
│   │   ├── config/
│   │   │   └── db.js
│   │   ├── controllers/
│   │   │   ├── analysisController.js
│   │   │   ├── healthController.js
│   │   │   ├── repoController.js
│   │   │   └── reportController.js
│   │   ├── middleware/
│   │   │   ├── errorHandler.js
│   │   │   └── notFound.js
│   │   ├── models/
│   │   │   └── ImpactReport.js
│   │   ├── routes/
│   │   │   ├── analysisRoutes.js
│   │   │   ├── healthRoutes.js
│   │   │   ├── repoRoutes.js
│   │   │   └── reportRoutes.js
│   │   ├── services/
│   │   │   ├── analysis/
│   │   │   │   ├── astDependencyExtractor.js
│   │   │   │   ├── dependencyGraph.js
│   │   │   │   ├── modulePathResolver.js
│   │   │   │   └── repoAnalysisService.js
│   │   │   ├── githubService.js
│   │   │   └── reportService.js
│   │   ├── utils/
│   │   │   ├── AppError.js
│   │   │   ├── githubUrlValidator.js
│   │   │   └── ttlCache.js
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/
│   │   ├── analysisController.test.js
│   │   ├── astDependencyExtractor.test.js
│   │   ├── dependencyGraph.test.js
│   │   ├── githubService.test.js
│   │   ├── githubUrlValidator.test.js
│   │   ├── modulePathResolver.test.js
│   │   ├── repoAnalysisService.test.js
│   │   ├── reportController.test.js
│   │   ├── reportService.test.js
│   │   └── ttlCache.test.js
│   ├── .env.example
│   └── package.json
│
├── docs/
│   ├── ARCHITECTURE.md
│   ├── CODE0_USAGE.md
│   └── screenshots/
├── .env.example
├── .gitignore
└── README.md
```

---

## Local Development Setup

### Prerequisites & Installation

- **Node.js** `v18+` (verified on `v22.21.0`)
- **npm** `v9+` (verified on `10.9.4`)
- **MongoDB** (local MongoDB Community Server on `localhost:27017`, or a MongoDB Atlas URI)
- **Git**

Install dependencies for both services:

```bash
cd server
npm install

cd ../client
npm install
```

### Local Environment Variable Setup

Create local `.env` files from the provided templates (ignored by `.gitignore` — never commit `.env` files or real credentials):

#### Backend (`server/.env`)

Copy `server/.env.example` to `server/.env`:

```env
PORT=5000
MONGODB_URI=mongodb://localhost:27017/changelens
CLIENT_URL=http://localhost:5173
GITHUB_TOKEN=
```

| Variable | Required | Description |
| :--- | :--- | :--- |
| `PORT` | No (default `5000`) | HTTP port for the Express server (`process.env.PORT`). |
| `MONGODB_URI` | Recommended | MongoDB connection string (`mongodb://localhost:27017/changelens` for local MongoDB, or an Atlas SRV URI). If unset or unreachable, the server continues running and reports `disconnected` in `/api/health`. |
| `CLIENT_URL` | No (default `http://localhost:5173`) | Allowed CORS origin for the React frontend. |
| `GITHUB_TOKEN` | Optional | Fine-grained GitHub PAT scoped strictly to **Public Repositories (read-only)**. Raises GitHub REST API rate limit from `60` to `5,000` requests/hour. Kept backend-only; never use a classic `repo` token with private repo access. |

#### Frontend (`client/.env`)

Copy `client/.env.example` to `client/.env`:

```env
VITE_API_URL=http://localhost:5000/api
```

| Variable | Required | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | No (default `http://localhost:5000/api`) | Base URL used by the Axios API client (`client/src/services/api.js`), falling back to `http://localhost:5000/api` for local development. |

### Running Locally

1. Ensure your local **MongoDB Community Server** service is running on `localhost:27017` (or that `MONGODB_URI` in `server/.env` points to your configured database).
2. Run the backend and frontend in two separate terminals:

```bash
# Terminal 1 – Backend (development with nodemon)
cd server
npm run dev
# Or production mode: npm start
```

```bash
# Terminal 2 – Frontend (Vite dev server)
cd client
npm run dev
```

3. Open `http://localhost:5173` in your browser and confirm `GET http://localhost:5000/api/health` reports `"status": "ok"` and `"database.status": "connected"`.

---

## Cloud Deployment (MongoDB Atlas + Render + Vercel)

ChangeLens is structured as a decoupled client–server application ready for hosted deployment using **MongoDB Atlas** (database), **Render** (Express API), and **Vercel** (React + Vite SPA).

### Recommended Deployment Order

1. **MongoDB Atlas** → create cluster, database user, and network access, then copy `MONGODB_URI`.
2. **Render (Backend)** → deploy `server/` using `MONGODB_URI` and obtain the live Render service URL (`https://<your-render-service>.onrender.com`).
3. **Vercel (Frontend)** → deploy `client/` with `VITE_API_URL` pointing to `https://<your-render-service>.onrender.com/api` and obtain the live Vercel URL (`https://<your-vercel-app>.vercel.app`).
4. **Update Render `CLIENT_URL`** → update `CLIENT_URL` in Render to match the exact Vercel production URL (without a trailing slash) so CORS permits requests from the deployed UI.

### 1. MongoDB Atlas Setup

1. Sign in to [MongoDB Atlas](https://www.mongodb.com/atlas) and create a project and cluster (the shared free tier works for evaluation).
2. Under **Database Access**, create a database user with a strong password and `readWriteAnyDatabase` (or `readWrite` on the `changelens` database).
3. Under **Network Access**, allow connections from your Render backend (add `0.0.0.0/0` if using dynamic Render outbound IPs, or allowlist Render's static outbound IP addresses if configured on your Render plan).
4. Click **Connect → Drivers (Node.js)** and copy the SRV connection string, inserting the database name `changelens` before the query string:
   ```text
   mongodb+srv://<db_username>:<db_password>@<cluster-host>/changelens?retryWrites=true&w=majority
   ```
   *(Replace placeholders only inside Render's Environment settings — never commit credentials into repository files.)*

### 2. Render Backend Deployment (`server/`)

Create a new **Web Service** on [Render](https://render.com) connected to your GitHub repository:

| Setting | Value |
| :--- | :--- |
| **Root Directory** | `server` |
| **Runtime** | `Node` |
| **Build Command** | `npm install` |
| **Start Command** | `npm start` (`node src/server.js`) |

Configure the following **Environment Variables** in Render (Render assigns `PORT` automatically and `server/src/server.js` listens on `process.env.PORT`):

| Variable | Required | Value |
| :--- | :--- | :--- |
| `MONGODB_URI` | Yes | Your MongoDB Atlas connection string from Step 1. |
| `CLIENT_URL` | Yes | Exact Vercel frontend URL with **no trailing slash** (e.g., `https://<your-vercel-app>.vercel.app`). During initial deployment before Vercel is live, use a temporary placeholder and update it in Step 4. |
| `NODE_ENV` | Recommended | `production` (suppresses stack traces in API error responses). |
| `GITHUB_TOKEN` | Optional | Fine-grained GitHub PAT with **Public Repositories (read-only)** access only. Improves GitHub REST API rate limits (`5,000` req/hr) while remaining strictly on the backend. |

Once deployed, note your Render URL (e.g., `https://<your-render-service>.onrender.com`).

### 3. Vercel Frontend Deployment (`client/`)

Import your GitHub repository into [Vercel](https://vercel.com):

| Setting | Value |
| :--- | :--- |
| **Framework Preset** | `Vite` |
| **Root Directory** | `client` |
| **Build Command** | `npm run build` |
| **Output Directory** | `dist` |

Configure the **Environment Variable** in Vercel (**Settings → Environment Variables**):

| Variable | Required | Value |
| :--- | :--- | :--- |
| `VITE_API_URL` | Yes | `https://<your-render-service>.onrender.com/api` (must include the `/api` suffix and **no trailing slash**). |

> **Security Note:** Never configure `GITHUB_TOKEN`, `MONGODB_URI`, or any backend secret in Vercel `VITE_*` variables, as Vite embeds `VITE_*` values into public browser bundles.

Deploy the project and note your live Vercel production URL (e.g., `https://<your-vercel-app>.vercel.app`).

### 4. Update `CLIENT_URL` on Render for CORS

Return to your **Render service → Environment**, set `CLIENT_URL` to your exact Vercel URL (`https://<your-vercel-app>.vercel.app`, with **no trailing `/`**), and save so Render restarts with the updated CORS origin.

### 5. Verify the Deployed Health Endpoint & Database Connection

1. Open or request the Render health endpoint (allow ~30–60 seconds if a free-tier Render instance is waking from idle):
   ```text
   https://<your-render-service>.onrender.com/api/health
   ```
2. Confirm the JSON response includes `"status": "ok"` and connected Atlas database status:
   ```json
   {
     "status": "ok",
     "service": "ChangeLens API",
     "database": {
       "configured": true,
       "status": "connected",
       "readyState": 1
     }
   }
   ```
3. Open your Vercel URL (`https://<your-vercel-app>.vercel.app`), verify the **System Status** panel shows both **API** and **MongoDB** connected, inspect a public repository, run **Analyze Impact**, and save/reload a report under **Saved Reports** to verify end-to-end Atlas persistence.

---

## API Endpoint Documentation

### `GET /api/health`
Confirms the Express server is running and reports live Mongoose connection status.

- **Response (`200`):**
  ```json
  {
    "status": "ok",
    "service": "ChangeLens API",
    "message": "Backend server is running.",
    "timestamp": "2026-12-13T13:06:15.632Z",
    "uptimeSeconds": 2.61,
    "database": {
      "configured": true,
      "status": "connected",
      "readyState": 1
    }
  }
  ```

### `POST /api/repos/inspect`
Validates a public GitHub URL, fetches repository metadata, and returns the filtered JS/TS file tree.

- **Request Body:** `{ "repoUrl": "https://github.com/expressjs/cors" }`
- **Response (`200`):** Returns `{ status, repository, tree: { supportedFileCount, totalSupportedFileCount, fileListTruncated, totalTreeEntries, truncated, isComplete, files }, rateLimit, cached }`.
- **Errors:** `400 INVALID_REPO_URL` / `UNSUPPORTED_HOST`, `404 REPO_NOT_FOUND` (missing or private), `409 EMPTY_REPOSITORY`, `429 RATE_LIMITED`, `502 GITHUB_UNREACHABLE`.

### `GET /api/repos/file`
Fetches and decodes a single source file from a verified public repository.

- **Query Parameters:** `owner`, `repo`, `path` (required); `ref` (optional branch/ref).
- **Response (`200`):** `{ status: "ok", file: { path, name, extension, sha, size, content }, rateLimit, cached }`.
- **Errors:** `400 INVALID_OWNER` / `INVALID_REPO_NAME` / `INVALID_FILE_PATH` / `NOT_A_FILE`, `404 REPO_NOT_FOUND` / `FILE_NOT_FOUND`, `413 FILE_TOO_LARGE` (`>500 KB`), `415 BINARY_FILE`, `429 RATE_LIMITED`.

### `POST /api/analysis`
Runs AST dependency extraction, relative path resolution, graph construction, and BFS reverse impact analysis for a target file.

- **Request Body:** `{ "owner": "expressjs", "repo": "cors", "branch": "master", "targetFile": "lib/index.js" }` (also accepts `repoUrl` instead of `owner`/`repo`; `branch` is optional and defaults to the repository's default branch).
- **Response (`200`):** `{ status: "ok", repository, branch, targetFile, impact, graph, diagnostics, completeness, warnings, rateLimit, cached }`.
- **Errors:** `400 MISSING_TARGET_FILE` / `INVALID_FILE_PATH` / `INVALID_REF` / `INVALID_REPO_URL`, `404 REPO_NOT_FOUND`, `429 RATE_LIMITED`, `502 GITHUB_UNREACHABLE`.

### `POST /api/reports`
Validates and stores a completed impact analysis snapshot in MongoDB using the `ImpactReport` Mongoose model.

- **Request Body:** `{ "repository": { "owner", "repo", "fullName", "htmlUrl", "defaultBranch" }, "branch", "targetFile", "impact", "graph", "diagnostics", "completeness", "warnings" }` (`summary` metrics are computed on the server).
- **Response (`201`):** `{ status: "ok", report }`.
- **Errors:** `400 INVALID_REPORT_PAYLOAD`, `503 DATABASE_UNAVAILABLE`.

### `GET /api/reports`
Lists previously saved impact reports from MongoDB ordered newest-first, projecting out heavy `graph` and `diagnostics` fields on list responses.

- **Query Parameters:** Optional `limit` (default `30`, max `100`) and `repository` filter (`owner/repo`).
- **Response (`200`):** `{ status: "ok", count, reports }`.
- **Errors:** `400 INVALID_QUERY`, `503 DATABASE_UNAVAILABLE`.

### `GET /api/reports/:id`
Retrieves the complete saved impact report document (including `impact`, `graph`, `diagnostics`, `completeness`, and `warnings`) from MongoDB by ObjectId.

- **Response (`200`):** `{ status: "ok", report }`.
- **Errors:** `400 INVALID_REPORT_ID`, `404 REPORT_NOT_FOUND`, `503 DATABASE_UNAVAILABLE`.

### `DELETE /api/reports/:id`
Deletes a saved impact report from MongoDB by ObjectId.

- **Response (`200`):** `{ status: "ok", id }`.
- **Errors:** `400 INVALID_REPORT_ID`, `404 REPORT_NOT_FOUND`, `503 DATABASE_UNAVAILABLE`.

---

## Testing & Verification

Run automated unit tests and the frontend production build:

```bash
# Backend unit tests
cd server
npm test

# Frontend unit tests and production build
cd client
npm test
npm run build
```

### Verified Results
- **Backend unit tests (`cd server; npm test`):** **61 / 61 passed** across 16 suites (`0` failed), covering URL/path validation, GitHub payload decoding & public-repo guards, TTL caching, Babel AST extraction, relative module path resolution, directed/reverse graph BFS & cycle detection, `repoAnalysisService` concurrency/rate-limit/partial-failure orchestration, `analysisController` validation, and `reportService` / `reportController` MongoDB saved-report validation and error handling.
- **Frontend unit tests (`cd client; npm test`):** **18 / 18 passed** across 8 suites (`0` failed), covering Axios `AbortController` cancellation, ego-graph layout, JSON impact report generation/download, Saved Reports API/view helpers, and syntax tokenization.
- **Frontend production build (`cd client; npm run build`):** Built cleanly (`105` modules transformed into `client/dist/`).
- **Live backend endpoint checks:** `GET /api/health` (`200`, MongoDB `connected`), `POST /api/repos/inspect`, `GET /api/repos/file`, `POST /api/analysis` (`200`), and Saved Reports MongoDB persistence (`POST /api/reports`, `GET /api/reports`, `GET /api/reports/:id`, `DELETE /api/reports/:id`) verified across backend restarts.

---

## Screenshots

### 1. Workspace Overview
![Workspace Overview](docs/screenshots/01-overview.png)

### 2. Repository Explorer
![Repository Explorer](docs/screenshots/02-repository-explorer.png)

### 3. Impact Analysis & Dependency Graph
![Impact Analysis](docs/screenshots/03-impact-analysis.png)

### 4. Diagnostics & Export Panel
![Diagnostics Panel](docs/screenshots/04-diagnostics-panel.png)

---

## Current Limitations & Planned Improvements

### Current Limitations
- **Public repositories only:** Private GitHub repositories and authenticated user accounts/OAuth flows are not supported; saved reports are shared per MongoDB instance without per-user authentication.
- **GitHub API rate limit & batch cap:** Without `GITHUB_TOKEN`, GitHub limits requests to 60/hour. Analysis caps fetched files at `150` per run (`DEFAULT_MAX_ANALYZED_FILES`), skips files larger than `500 KB`, and explorer trees are capped at `2,000` files (`MAX_RETURNED_FILES`).
- **Module resolution scope:** Supports relative POSIX paths (`.js`, `.jsx`, `.ts`, `.tsx`, `index.*`, `.js` → `.ts`/`.tsx`). Custom `tsconfig.json` `paths` aliases (`@/...`), Webpack aliases, barrel-file symbol pruning, and non-literal dynamic imports (`require(variable)`) are not resolved.
- **In-memory live GitHub caches:** Completed impact reports can be saved permanently to MongoDB via `ImpactReport`, while intermediate GitHub repository trees and raw source fetches remain cached in server/client memory with short TTLs (`ttlCache.js`).

### Planned Improvements (Future Phases)
- Support `tsconfig.json` / `jsconfig.json` path alias resolution (`@/*`).
- Add optional GitHub tarball/zip fetching for large repositories so unauthenticated users can analyze >150 files without hitting the REST API rate limit.
- Add end-to-end Playwright browser tests covering the full UI and Saved Reports workflow.
