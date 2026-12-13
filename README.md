# ChangeLens – GitHub Code Change Impact Analyzer

ChangeLens is a full-stack MERN application designed to help developers inspect public GitHub repositories, map JavaScript and TypeScript file dependencies, and understand which components could be affected when a source file changes.

> **Current Stage:** Phase 1 – Project Foundation & Architecture  
> This phase establishes the decoupled React/Vite frontend, modular Express.js backend, MongoDB/Mongoose connection layer, environment configuration, and live health-check communication. Repository fetching, AST parsing, and dependency impact analysis will be implemented in subsequent phases.

---

## Problem Statement

When modifying a shared module, utility, or UI component in an unfamiliar codebase, developers often struggle to answer a simple question: *"What else in this repository depends on this file?"* Manually grepping across directories is error-prone and misses transitive relationships. ChangeLens aims to solve this by analyzing JavaScript/TypeScript import graphs in public GitHub repositories and highlighting potentially impacted files before changes are merged.

---

## Technology Stack

- **Frontend:** React, Vite, JavaScript, Plain CSS
- **Backend:** Node.js, Express.js
- **Database:** MongoDB, Mongoose
- **HTTP Client:** Axios
- **Version Control:** Git & GitHub

---

## Folder Structure

```text
ChangeLens/
├── client/                     # React + Vite frontend
│   ├── src/
│   │   ├── components/         # Reusable UI components
│   │   ├── pages/              # Page-level views
│   │   ├── services/           # Axios API client & endpoint helpers
│   │   ├── styles/             # Plain CSS stylesheets
│   │   ├── App.jsx             # Root React component
│   │   └── main.jsx            # React DOM entry point
│   ├── .env.example            # Frontend environment template
│   ├── index.html              # Vite HTML shell
│   ├── package.json
│   └── vite.config.js
│
├── server/                     # Node.js + Express backend
│   ├── src/
│   │   ├── config/             # Database & environment configuration
│   │   ├── controllers/        # Route request handlers
│   │   ├── middleware/         # 404 & centralized error handlers
│   │   ├── models/             # Mongoose schemas (Phase 2+)
│   │   ├── routes/             # Express route definitions
│   │   ├── services/           # Business & integration logic (Phase 2+)
│   │   ├── utils/              # Shared backend utilities (Phase 2+)
│   │   ├── app.js              # Express app setup & middleware wiring
│   │   └── server.js           # HTTP server & DB bootstrap
│   ├── .env.example            # Backend environment template
│   └── package.json
│
├── docs/                       # Architecture notes & phase docs
├── .env.example                # Workspace environment reference
├── .gitignore
└── README.md
```

---

## Prerequisites

- **Node.js** `v18+` (verified on `v22.21.0`)
- **npm** `v9+`
- **MongoDB** (local MongoDB Community Server or a MongoDB Atlas connection URI)
- **Git**

---

## Installation Instructions

1. **Clone or open the repository:**

   ```bash
   cd ChangeLens
   ```

2. **Install backend dependencies:**

   ```bash
   cd server
   npm install
   ```

3. **Install frontend dependencies:**

   ```bash
   cd ../client
   npm install
   ```

---

## Environment Variable Setup

Create local `.env` files from the provided `.env.example` templates. Actual `.env` files are ignored by Git.

### 1. Backend (`server/.env`)

Copy `server/.env.example` to `server/.env`:

```env
PORT=5000
MONGODB_URI=mongodb://localhost:27017/changelens
CLIENT_URL=http://localhost:5173
```

- `PORT`: Port on which the Express server listens (default `5000`).
- `MONGODB_URI`: MongoDB connection string (local instance or Atlas URI).
- `CLIENT_URL`: Allowed frontend origin for CORS (default Vite dev server `http://localhost:5173`).

### 2. Frontend (`client/.env`)

Copy `client/.env.example` to `client/.env`:

```env
VITE_API_URL=http://localhost:5000/api
```

- `VITE_API_URL`: Base URL of the Express API used by Axios.

---

## Running the Project

Start the backend and frontend in separate terminals:

### 1. Start the Backend Server

```bash
cd server
npm run dev
```

For production/non-watch mode:

```bash
npm start
```

Verify the health endpoint at: `http://localhost:5000/api/health`

### 2. Start the Frontend Development Server

```bash
cd client
npm run dev
```

Open the Vite URL (typically `http://localhost:5173`) in your browser. The home page will display the ChangeLens overview, the Phase 2 repository input placeholder, and the live status returned from `GET /api/health`.
