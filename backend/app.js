import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import authRoutes from './routes/authRoutes.js';
import stockRoutes from './routes/stockRoutes.js';
import transactionRoutes from './routes/transactionRoutes.js';
import { authenticate, authorizeAdmin } from './middleware/authMiddleWare.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { getActiveProviderMode } from './services/marketDataService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const openApiSpec = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'docs', 'openapi.json'), 'utf8')
);

function buildCorsOptions() {
  const raw = process.env.FRONTEND || '';
  const allowed = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (allowed.length === 0) {
    return {
      origin: ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173'],
      credentials: true,
    };
  }

  return {
    origin: (origin, callback) => {
      if (!origin || allowed.includes(origin) || allowed.includes('*')) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
  };
}

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors(buildCorsOptions()));
  app.use(express.json({ limit: '100kb' }));

  const isTest = process.env.NODE_ENV === 'test';

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isTest,
    message: { message: 'Too many authentication attempts. Please try again shortly.' },
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isTest,
    message: { message: 'Rate limit exceeded. Please slow down.' },
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/signup', authLimiter);

  app.get('/api/health', (req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    res.status(200).json({
      status: dbReady ? 'ok' : 'degraded',
      service: 'tradegate-api',
      db: dbReady ? 'connected' : 'disconnected',
      marketDataMode: getActiveProviderMode(),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/docs/openapi.json', (req, res) => {
    res.status(200).json(openApiSpec);
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/stocks', stockRoutes);
  app.use('/api/transactions', transactionRoutes);

  app.get('/', authenticate, authorizeAdmin, (req, res) => {
    res.json({ message: 'TradeGate Admin API operational' });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp();
