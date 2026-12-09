import express from 'express';
import { z } from 'zod';
import {
  addToWatchlist,
  getBatchQuotesHandler,
  getMarketMoversHandler,
  getStockHistory,
  getWatchlist,
  removeFromWatchlist,
  searchStock,
  searchTickersHandler,
} from '../controller/stockController.js';
import { authenticate } from '../middleware/authMiddleWare.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

const symbolParamSchema = z.object({
  symbol: z
    .string()
    .trim()
    .min(1, 'Stock symbol is required')
    .max(10, 'Stock symbol is too long'),
});

const watchlistBodySchema = z.object({
  symbol: z
    .string()
    .trim()
    .min(1, 'Stock symbol is required')
    .max(10, 'Stock symbol is too long'),
});

const historyQuerySchema = z.object({
  days: z.coerce.number().int().min(5).max(365).optional(),
});

router.get('/search', searchTickersHandler);
router.get('/search/:symbol', validate({ params: symbolParamSchema }), searchStock);
router.get('/quotes', getBatchQuotesHandler);
router.get('/movers', getMarketMoversHandler);
router.get(
  '/history/:symbol',
  validate({ params: symbolParamSchema, query: historyQuerySchema }),
  getStockHistory
);

router.get('/watchlist', authenticate, getWatchlist);
router.post('/watchlist', authenticate, validate({ body: watchlistBodySchema }), addToWatchlist);
router.delete(
  '/watchlist/:symbol',
  authenticate,
  validate({ params: symbolParamSchema }),
  removeFromWatchlist
);

export default router;
