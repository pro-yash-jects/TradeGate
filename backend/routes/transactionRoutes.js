import express from 'express';
import { z } from 'zod';
import {
  cancelMyOrder,
  getAllTransactions,
  getMyTransactions,
  getPortfolio,
  getPublicRiskPolicy,
  getRiskPolicy,
  matchLimitOrdersHandler,
  placeBuyOrder,
  placeSellOrder,
  reviewTransaction,
  updateRiskPolicy,
} from '../controller/transactionController.js';
import { authenticate, authorizeAdmin } from '../middleware/authMiddleWare.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

const objectIdParam = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid transaction ID'),
});

const orderBodySchema = z
  .object({
    symbol: z.string().trim().min(1, 'Stock symbol is required').max(10),
    quantity: z.coerce
      .number()
      .int('Quantity must be a whole number of shares')
      .min(1, 'Quantity must be at least 1'),
    orderType: z.enum(['market', 'limit']).default('market'),
    limitPrice: z.coerce.number().positive('Limit price must be positive').optional().nullable(),
    clientOrderId: z.string().trim().min(1).max(120).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.orderType === 'limit' && (!val.limitPrice || val.limitPrice <= 0)) {
      ctx.addIssue({
        code: 'custom',
        path: ['limitPrice'],
        message: 'Limit orders require a positive limitPrice',
      });
    }
  });

const myTxQuerySchema = z.object({
  status: z.enum(['all', 'pending', 'approved', 'rejected', 'cancelled']).optional(),
  symbol: z.string().trim().max(10).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

const allTxQuerySchema = z.object({
  status: z.enum(['all', 'pending', 'approved', 'rejected', 'cancelled']).optional(),
});

const reviewBodySchema = z.object({
  status: z.enum(['approved', 'rejected']),
  reviewNote: z.string().trim().max(300).optional(),
});

const policyUpdateSchema = z.object({
  autoApproveMaxNotional: z.coerce.number().min(0).max(1_000_000).optional(),
  maxSingleOrderNotional: z.coerce.number().min(100).max(10_000_000).optional(),
  maxOrderQuantity: z.coerce.number().int().min(1).max(1_000_000).optional(),
  gateAllOrders: z.boolean().optional(),
  tradingHalted: z.boolean().optional(),
});

// Trader endpoints
router.get('/', authenticate, validate({ query: myTxQuerySchema }), getMyTransactions);
router.get('/portfolio', authenticate, getPortfolio);
router.get('/policy/public', authenticate, getPublicRiskPolicy);
router.post('/buy', authenticate, validate({ body: orderBodySchema }), placeBuyOrder);
router.post('/sell', authenticate, validate({ body: orderBodySchema }), placeSellOrder);
router.post('/match-limits', authenticate, matchLimitOrdersHandler);
router.post('/:id/cancel', authenticate, validate({ params: objectIdParam }), cancelMyOrder);

// Admin compliance & risk operations endpoints
router.get('/all', authenticate, authorizeAdmin, validate({ query: allTxQuerySchema }), getAllTransactions);
router.get('/policy', authenticate, authorizeAdmin, getRiskPolicy);
router.patch('/policy', authenticate, authorizeAdmin, validate({ body: policyUpdateSchema }), updateRiskPolicy);
router.patch(
  '/:id',
  authenticate,
  authorizeAdmin,
  validate({ params: objectIdParam, body: reviewBodySchema }),
  reviewTransaction
);

export default router;
