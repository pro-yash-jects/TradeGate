import { Transaction } from '../models/Transaction.js';
import { getOrCreatePolicy, updatePolicy } from '../services/riskGateService.js';
import { getPortfolioSummary } from '../services/portfolioService.js';
import {
  cancelOrder,
  matchUserLimitOrders,
  placeOrder,
  reviewOrder,
} from '../services/tradingService.js';

export const getMyTransactions = async (req, res) => {
  await matchUserLimitOrders(req.user.id).catch(() => {});
  const { status, symbol, limit = 100 } = req.validated?.query || {};
  const filter = { userId: req.user.id };
  if (status && status !== 'all') filter.status = status;
  if (symbol) filter.symbol = symbol.toUpperCase();

  const transactions = await Transaction.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit);

  res.status(200).json(transactions);
};

export const getPortfolio = async (req, res) => {
  await matchUserLimitOrders(req.user.id).catch(() => {});
  const portfolio = await getPortfolioSummary(req.user.id);
  res.status(200).json(portfolio);
};

export const placeBuyOrder = async (req, res) => {
  const idempotencyKey = req.get('Idempotency-Key') || req.body.clientOrderId;
  const { transaction, idempotentHit } = await placeOrder({
    userId: req.user.id,
    type: 'buy',
    symbol: req.body.symbol,
    quantity: req.body.quantity,
    orderType: req.body.orderType,
    limitPrice: req.body.limitPrice,
    clientOrderId: idempotencyKey,
  });

  res.status(idempotentHit ? 200 : 201).json({
    message:
      transaction.status === 'approved'
        ? `Buy order for ${transaction.quantity} ${transaction.symbol} executed`
        : `Buy order for ${transaction.quantity} ${transaction.symbol} queued (${transaction.pendingKind})`,
    transaction,
    idempotentHit,
  });
};

export const placeSellOrder = async (req, res) => {
  const idempotencyKey = req.get('Idempotency-Key') || req.body.clientOrderId;
  const { transaction, idempotentHit } = await placeOrder({
    userId: req.user.id,
    type: 'sell',
    symbol: req.body.symbol,
    quantity: req.body.quantity,
    orderType: req.body.orderType,
    limitPrice: req.body.limitPrice,
    clientOrderId: idempotencyKey,
  });

  res.status(idempotentHit ? 200 : 201).json({
    message:
      transaction.status === 'approved'
        ? `Sell order for ${transaction.quantity} ${transaction.symbol} executed`
        : `Sell order for ${transaction.quantity} ${transaction.symbol} queued (${transaction.pendingKind})`,
    transaction,
    idempotentHit,
  });
};

export const cancelMyOrder = async (req, res) => {
  const transaction = await cancelOrder({
    userId: req.user.id,
    transactionId: req.params.id,
  });

  res.status(200).json({
    message: 'Pending order cancelled and reserved balance released',
    transaction,
  });
};

export const matchLimitOrdersHandler = async (req, res) => {
  const updated = await matchUserLimitOrders(req.user.id);
  res.status(200).json({
    message:
      updated.length > 0
        ? `Evaluated and updated ${updated.length} limit order(s)`
        : 'No open limit orders met target price',
    updated,
  });
};

export const getAllTransactions = async (req, res) => {
  const { status } = req.validated?.query || {};
  const filter = {};
  if (status && status !== 'all') filter.status = status;

  const transactions = await Transaction.find(filter)
    .populate('userId', 'firstName lastName email')
    .populate('reviewedBy', 'firstName lastName email')
    .sort({ createdAt: -1 })
    .limit(200);

  res.status(200).json(transactions);
};

export const reviewTransaction = async (req, res) => {
  const transaction = await reviewOrder({
    adminId: req.user.id,
    transactionId: req.params.id,
    status: req.body.status,
    reviewNote: req.body.reviewNote || '',
  });

  res.status(200).json({
    message: `Transaction ${req.body.status}`,
    transaction,
  });
};

export const getPublicRiskPolicy = async (req, res) => {
  const policy = await getOrCreatePolicy();
  res.status(200).json({
    autoApproveMaxNotional: policy.autoApproveMaxNotional,
    maxSingleOrderNotional: policy.maxSingleOrderNotional,
    maxOrderQuantity: policy.maxOrderQuantity,
    gateAllOrders: policy.gateAllOrders,
    tradingHalted: policy.tradingHalted,
  });
};

export const getRiskPolicy = async (req, res) => {
  const policy = await getOrCreatePolicy();
  res.status(200).json(policy);
};

export const updateRiskPolicy = async (req, res) => {
  const policy = await updatePolicy(req.body, req.user.id);
  res.status(200).json({
    message: 'TradeGate risk policy updated',
    policy,
  });
};
