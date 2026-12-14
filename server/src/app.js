import express from 'express';
import cors from 'cors';
import healthRoutes from './routes/healthRoutes.js';
import repoRoutes from './routes/repoRoutes.js';
import analysisRoutes from './routes/analysisRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import { notFoundHandler } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const app = express();

const allowedOrigin = process.env.CLIENT_URL || 'http://localhost:5173';

// Enable CORS for the decoupled React development client
app.use(
  cors({
    origin: allowedOrigin,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);

// Parse incoming JSON payloads (2 MB accommodates serialized dependency graphs)
app.use(express.json({ limit: '2mb' }));

// Core API routes
app.use('/api/health', healthRoutes);
app.use('/api/repos', repoRoutes);
app.use('/api/analysis', analysisRoutes);
app.use('/api/reports', reportRoutes);

// 404 and centralized error handling (must stay after all routes)
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
