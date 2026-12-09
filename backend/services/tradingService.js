import { User } from '../models/User.js';
import { Holding } from '../models/Holding.js';
import { Transaction } from '../models/Transaction.js';
import { AppError } from '../utils/AppError.js';
import { round2, round4 } from '../utils/money.js';
import { getQuote, normalizeSymbol } from './marketDataService.js';
import { evaluateOrderRisk, getOrCreatePolicy } from './riskGateService.js';

export function computeBuyHoldingMetrics(existing, buyQty, buyTotalAmount) {
  const prevQty = existing ? existing.quantity + existing.reservedQuantity : 0;
  const prevCostBasis = existing ? existing.totalCostBasis : 0;
  const newTotalCostBasis = round2(prevCostBasis + buyTotalAmount);
  const newOwnedQty = prevQty + buyQty;
  const newAvgBuyPrice = newOwnedQty > 0 ? round4(newTotalCostBasis / newOwnedQty) : 0;

  return {
    newTotalCostBasis,
    newAvgBuyPrice,
    newOwnedQty,
  };
}

export function computeSellHoldingMetrics(existing, sellQty, sellTotalProceeds) {
  const ownedBefore = existing.quantity + existing.reservedQuantity;
  const costPerShare = ownedBefore > 0 ? existing.totalCostBasis / ownedBefore : existing.avgBuyPrice;
  const costBasisSold = round2(costPerShare * sellQty);
  const realizedPnl = round2(sellTotalProceeds - costBasisSold);
  const ownedAfter = ownedBefore - sellQty;
  const newTotalCostBasis = ownedAfter <= 0 ? 0 : Math.max(0, round2(existing.totalCostBasis - costBasisSold));
  const newAvgBuyPrice = ownedAfter <= 0 ? 0 : round4(newTotalCostBasis / ownedAfter);

  return {
    costBasisSold,
    realizedPnl,
    newTotalCostBasis,
    newAvgBuyPrice,
    ownedAfter,
  };
}

async function applyBuyToHolding(userId, symbol, quantity, totalAmount) {
  const cleanAmount = round2(totalAmount);
  const existing = await Holding.findOne({ userId, symbol });
  if (!existing) {
    try {
      return await Holding.create({
        userId,
        symbol,
        quantity,
        reservedQuantity: 0,
        avgBuyPrice: round4(cleanAmount / quantity),
        totalCostBasis: cleanAmount,
        realizedPnl: 0,
      });
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
  }

  const updated = await Holding.findOneAndUpdate(
    { userId, symbol },
    [
      {
        $set: {
          quantity: { $add: ['$quantity', quantity] },
          totalCostBasis: { $round: [{ $add: ['$totalCostBasis', cleanAmount] }, 2] },
        },
      },
    ],
    { returnDocument: 'after', updatePipeline: true }
  );

  const owned = updated.quantity + updated.reservedQuantity;
  updated.avgBuyPrice = owned > 0 ? round4(updated.totalCostBasis / owned) : 0;
  await updated.save();
  return updated;
}

async function settleInstantSellHolding(userId, symbol, quantity, totalProceeds) {
  const before = await Holding.findOneAndUpdate(
    { userId, symbol, quantity: { $gte: quantity } },
    { $inc: { quantity: -quantity } },
    { returnDocument: 'before' }
  );

  if (!before) {
    throw new AppError(`Insufficient ${symbol} shares available to sell`, 400, 'INSUFFICIENT_SHARES');
  }

  const metrics = computeSellHoldingMetrics(before, quantity, totalProceeds);
  await Holding.findOneAndUpdate(
    { _id: before._id },
    [
      {
        $set: {
          totalCostBasis: metrics.newTotalCostBasis,
          avgBuyPrice: metrics.newAvgBuyPrice,
          realizedPnl: { $round: [{ $add: ['$realizedPnl', metrics.realizedPnl] }, 2] },
        },
      },
    ],
    { updatePipeline: true }
  );

  return { before, realizedPnl: metrics.realizedPnl };
}

async function restoreInstantSellHolding(before) {
  await Holding.findOneAndUpdate(
    { _id: before._id },
    {
      $set: {
        quantity: before.quantity,
        totalCostBasis: before.totalCostBasis,
        avgBuyPrice: before.avgBuyPrice,
        realizedPnl: before.realizedPnl,
      },
    }
  );
}

async function settleReservedSellHolding(userId, symbol, quantity, totalProceeds) {
  const before = await Holding.findOneAndUpdate(
    { userId, symbol, reservedQuantity: { $gte: quantity } },
    { $inc: { reservedQuantity: -quantity } },
    { returnDocument: 'before' }
  );

  if (!before) {
    throw new AppError(`Reserved shares for ${symbol} are no longer available`, 409, 'RESERVED_SHARES_MISSING');
  }

  const metrics = computeSellHoldingMetrics(before, quantity, totalProceeds);
  await Holding.findOneAndUpdate(
    { _id: before._id },
    [
      {
        $set: {
          totalCostBasis: metrics.newTotalCostBasis,
          avgBuyPrice: metrics.newAvgBuyPrice,
          realizedPnl: { $round: [{ $add: ['$realizedPnl', metrics.realizedPnl] }, 2] },
        },
      },
    ],
    { updatePipeline: true }
  );

  return metrics.realizedPnl;
}

async function debitCash(userId, amount) {
  return User.findOneAndUpdate(
    { _id: userId, status: 'active', cashBalance: { $gte: amount } },
    [
      {
        $set: {
          cashBalance: { $round: [{ $subtract: ['$cashBalance', amount] }, 2] },
        },
      },
    ],
    { returnDocument: 'after', updatePipeline: true }
  );
}

async function creditCash(userId, amount) {
  return User.findOneAndUpdate(
    { _id: userId },
    [
      {
        $set: {
          cashBalance: { $round: [{ $add: ['$cashBalance', amount] }, 2] },
        },
      },
    ],
    { returnDocument: 'after', updatePipeline: true }
  );
}

async function reserveCash(userId, amount) {
  return User.findOneAndUpdate(
    { _id: userId, status: 'active', cashBalance: { $gte: amount } },
    [
      {
        $set: {
          cashBalance: { $round: [{ $subtract: ['$cashBalance', amount] }, 2] },
          reservedCash: { $round: [{ $add: ['$reservedCash', amount] }, 2] },
        },
      },
    ],
    { returnDocument: 'after', updatePipeline: true }
  );
}

async function releaseReservedCash(userId, amount, { refundToCash = false } = {}) {
  const updated = await User.findOneAndUpdate(
    { _id: userId, reservedCash: { $gte: amount } },
    [
      {
        $set: {
          reservedCash: { $round: [{ $subtract: ['$reservedCash', amount] }, 2] },
          ...(refundToCash
            ? { cashBalance: { $round: [{ $add: ['$cashBalance', amount] }, 2] } }
            : {}),
        },
      },
    ],
    { returnDocument: 'after', updatePipeline: true }
  );
  if (!updated) {
    throw new AppError('Reserved escrow balance mismatch during settlement', 409, 'ESCROW_MISMATCH');
  }
  return updated;
}

/**
 * Places a buy or sell order (market or limit) with idempotency, risk gating,
 * and atomic cash/share escrow reservation.
 */
export async function placeOrder({
  userId,
  type,
  symbol: rawSymbol,
  quantity: rawQuantity,
  orderType = 'market',
  limitPrice = null,
  clientOrderId = undefined,
}) {
  const symbol = normalizeSymbol(rawSymbol);
  const quantity = Math.floor(Number(rawQuantity));
  if (!Number.isFinite(quantity) || quantity < 1) {
    throw new AppError('Quantity must be a positive integer', 400, 'INVALID_QUANTITY');
  }

  if (clientOrderId) {
    const existing = await Transaction.findOne({ userId, clientOrderId });
    if (existing) {
      return { transaction: existing, idempotentHit: true };
    }
  }

  const [quote, policy] = await Promise.all([
    getQuote(symbol),
    getOrCreatePolicy(),
  ]);

  const evaluation = evaluateOrderRisk({
    type,
    orderType,
    quantity,
    marketPrice: quote.price,
    limitPrice: limitPrice !== null && limitPrice !== undefined ? Number(limitPrice) : null,
    policy,
  });

  const { status, pendingKind, effectivePrice, totalAmount, gateReason } = evaluation;

  if (type === 'buy') {
    if (status === 'approved') {
      const debited = await debitCash(userId, totalAmount);
      if (!debited) {
        throw new AppError('Insufficient available buying power for this order', 400, 'INSUFFICIENT_FUNDS');
      }

      try {
        await applyBuyToHolding(userId, symbol, quantity, totalAmount);
        const tx = await Transaction.create({
          userId,
          symbol,
          type: 'buy',
          orderType,
          quantity,
          limitPrice: orderType === 'limit' ? round2(limitPrice) : null,
          price: effectivePrice,
          totalAmount,
          status: 'approved',
          pendingKind: 'none',
          gateReason,
          executedAt: new Date(),
          clientOrderId: clientOrderId || undefined,
        });
        return { transaction: tx, idempotentHit: false };
      } catch (err) {
        await creditCash(userId, totalAmount);
        if (err.code === 11000 && clientOrderId) {
          const dup = await Transaction.findOne({ userId, clientOrderId });
          if (dup) return { transaction: dup, idempotentHit: true };
        }
        throw err;
      }
    }

    // Pending buy: move funds from cashBalance to reservedCash escrow
    const reserved = await reserveCash(userId, totalAmount);
    if (!reserved) {
      throw new AppError('Insufficient available buying power to reserve this order', 400, 'INSUFFICIENT_FUNDS');
    }

    try {
      const tx = await Transaction.create({
        userId,
        symbol,
        type: 'buy',
        orderType,
        quantity,
        limitPrice: orderType === 'limit' ? round2(limitPrice) : null,
        price: effectivePrice,
        totalAmount,
        status: 'pending',
        pendingKind,
        gateReason,
        clientOrderId: clientOrderId || undefined,
      });
      return { transaction: tx, idempotentHit: false };
    } catch (err) {
      await releaseReservedCash(userId, totalAmount, { refundToCash: true }).catch(() => {});
      if (err.code === 11000 && clientOrderId) {
        const dup = await Transaction.findOne({ userId, clientOrderId });
        if (dup) return { transaction: dup, idempotentHit: true };
      }
      throw err;
    }
  }

  // SELL order
  if (status === 'approved') {
    const { before, realizedPnl } = await settleInstantSellHolding(
      userId,
      symbol,
      quantity,
      totalAmount
    );
    let cashCredited = false;
    try {
      await creditCash(userId, totalAmount);
      cashCredited = true;
      const tx = await Transaction.create({
        userId,
        symbol,
        type: 'sell',
        orderType,
        quantity,
        limitPrice: orderType === 'limit' ? round2(limitPrice) : null,
        price: effectivePrice,
        totalAmount,
        status: 'approved',
        pendingKind: 'none',
        gateReason,
        realizedPnl,
        executedAt: new Date(),
        clientOrderId: clientOrderId || undefined,
      });
      return { transaction: tx, idempotentHit: false };
    } catch (err) {
      if (cashCredited) {
        await debitCash(userId, totalAmount).catch(() => {});
      }
      await restoreInstantSellHolding(before).catch(() => {});
      if (err.code === 11000 && clientOrderId) {
        const dup = await Transaction.findOne({ userId, clientOrderId });
        if (dup) return { transaction: dup, idempotentHit: true };
      }
      throw err;
    }
  }

  // Pending sell: reserve shares atomically
  const locked = await Holding.findOneAndUpdate(
    { userId, symbol, quantity: { $gte: quantity } },
    { $inc: { quantity: -quantity, reservedQuantity: quantity } },
    { returnDocument: 'after' }
  );
  if (!locked) {
    throw new AppError(`Insufficient ${symbol} shares available to sell`, 400, 'INSUFFICIENT_SHARES');
  }

  try {
    const tx = await Transaction.create({
      userId,
      symbol,
      type: 'sell',
      orderType,
      quantity,
      limitPrice: orderType === 'limit' ? round2(limitPrice) : null,
      price: effectivePrice,
      totalAmount,
      status: 'pending',
      pendingKind,
      gateReason,
      clientOrderId: clientOrderId || undefined,
    });
    return { transaction: tx, idempotentHit: false };
  } catch (err) {
    await Holding.findOneAndUpdate(
      { userId, symbol, reservedQuantity: { $gte: quantity } },
      { $inc: { quantity, reservedQuantity: -quantity } }
    );
    if (err.code === 11000 && clientOrderId) {
      const dup = await Transaction.findOne({ userId, clientOrderId });
      if (dup) return { transaction: dup, idempotentHit: true };
    }
    throw err;
  }
}

/**
 * Cancels a user's own pending order and releases reserved cash or shares.
 */
export async function cancelOrder({ userId, transactionId }) {
  const claimed = await Transaction.findOneAndUpdate(
    { _id: transactionId, userId, status: 'pending' },
    {
      $set: {
        status: 'cancelled',
        pendingKind: 'none',
        reviewNote: 'Cancelled by user',
      },
    },
    { returnDocument: 'after' }
  );

  if (!claimed) {
    const existing = await Transaction.findById(transactionId);
    if (!existing) {
      throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    }
    if (String(existing.userId) !== String(userId)) {
      throw new AppError('You do not have permission to cancel this order', 403, 'FORBIDDEN');
    }
    throw new AppError(`Cannot cancel order with status "${existing.status}"`, 409, 'ORDER_NOT_PENDING');
  }

  try {
    if (claimed.type === 'buy') {
      await releaseReservedCash(claimed.userId, claimed.totalAmount, { refundToCash: true });
    } else {
      const unlocked = await Holding.findOneAndUpdate(
        { userId: claimed.userId, symbol: claimed.symbol, reservedQuantity: { $gte: claimed.quantity } },
        { $inc: { quantity: claimed.quantity, reservedQuantity: -claimed.quantity } },
        { returnDocument: 'after' }
      );
      if (!unlocked) {
        throw new AppError('Reserved shares inconsistent during cancellation', 409, 'ESCROW_MISMATCH');
      }
    }
  } catch (err) {
    // Revert claimed status if escrow release unexpectedly failed
    await Transaction.findByIdAndUpdate(claimed._id, {
      $set: {
        status: 'pending',
        pendingKind: claimed.limitPrice ? 'limit' : 'compliance',
        reviewNote: '',
      },
    });
    throw err;
  }

  return claimed;
}

/**
 * Admin reviews a pending compliance order (approve or reject) with atomic settlement or refund.
 * Resting limit orders awaiting price triggers cannot be manually force-filled here.
 */
export async function reviewOrder({ adminId, transactionId, status, reviewNote = '' }) {
  if (!['approved', 'rejected'].includes(status)) {
    throw new AppError('Review status must be "approved" or "rejected"', 400, 'INVALID_REVIEW_STATUS');
  }

  const now = new Date();
  const claimed = await Transaction.findOneAndUpdate(
    { _id: transactionId, status: 'pending', pendingKind: 'compliance' },
    {
      $set: {
        status,
        pendingKind: 'none',
        reviewedBy: adminId,
        reviewedAt: now,
        reviewNote: reviewNote.trim(),
        ...(status === 'approved' ? { executedAt: now } : {}),
      },
    },
    { returnDocument: 'after' }
  );

  if (!claimed) {
    const existing = await Transaction.findById(transactionId);
    if (!existing) {
      throw new AppError('Transaction not found', 404, 'ORDER_NOT_FOUND');
    }
    if (existing.status === 'pending' && existing.pendingKind === 'limit') {
      throw new AppError(
        'Resting limit orders await market price execution and cannot be manually approved before trigger',
        409,
        'LIMIT_ORDER_NOT_TRIGGERED'
      );
    }
    throw new AppError(`Order already finalized with status "${existing.status}"`, 409, 'ORDER_ALREADY_FINALIZED');
  }

  try {
    if (status === 'approved') {
      if (claimed.type === 'buy') {
        await releaseReservedCash(claimed.userId, claimed.totalAmount, { refundToCash: false });
        await applyBuyToHolding(claimed.userId, claimed.symbol, claimed.quantity, claimed.totalAmount);
      } else {
        const realizedPnl = await settleReservedSellHolding(
          claimed.userId,
          claimed.symbol,
          claimed.quantity,
          claimed.totalAmount
        );
        claimed.realizedPnl = realizedPnl;
        await claimed.save();
        await creditCash(claimed.userId, claimed.totalAmount);
      }
    } else if (claimed.type === 'buy') {
      await releaseReservedCash(claimed.userId, claimed.totalAmount, { refundToCash: true });
    } else {
      const unlocked = await Holding.findOneAndUpdate(
        { userId: claimed.userId, symbol: claimed.symbol, reservedQuantity: { $gte: claimed.quantity } },
        { $inc: { quantity: claimed.quantity, reservedQuantity: -claimed.quantity } },
        { returnDocument: 'after' }
      );
      if (!unlocked) {
        throw new AppError('Reserved shares inconsistent during rejection', 409, 'ESCROW_MISMATCH');
      }
    }
  } catch (err) {
    await Transaction.findByIdAndUpdate(claimed._id, {
      $set: {
        status: 'pending',
        pendingKind: 'compliance',
        reviewedBy: null,
        reviewedAt: null,
        executedAt: null,
      },
    });
    throw err;
  }

  return claimed.populate('userId', 'firstName lastName email');
}

/**
 * Evaluates pending limit orders for a user against current market prices
 * and fills or escalates orders whose target price has been met.
 */
export async function matchUserLimitOrders(userId) {
  const openLimits = await Transaction.find({
    userId,
    status: 'pending',
    pendingKind: 'limit',
  });

  if (openLimits.length === 0) return [];

  const policy = await getOrCreatePolicy();
  if (policy.tradingHalted) return [];

  const settled = [];
  for (const tx of openLimits) {
    let quote;
    try {
      quote = await getQuote(tx.symbol);
    } catch {
      continue;
    }

    const priceMet =
      tx.type === 'buy' ? quote.price <= tx.limitPrice : quote.price >= tx.limitPrice;
    if (!priceMet) continue;

    const executionPrice = quote.price;
    const executionTotal = round2(tx.quantity * executionPrice);

    if (policy.gateAllOrders || executionTotal > policy.autoApproveMaxNotional) {
      const prevReserved = tx.totalAmount;
      const escalated = await Transaction.findOneAndUpdate(
        { _id: tx._id, status: 'pending', pendingKind: 'limit' },
        {
          $set: {
            pendingKind: 'compliance',
            price: executionPrice,
            totalAmount: executionTotal,
            gateReason: `Limit triggered at $${executionPrice.toFixed(2)} (limit $${tx.limitPrice.toFixed(2)}); queued for Compliance Gate`,
          },
        },
        { returnDocument: 'after' }
      );
      if (escalated) {
        if (tx.type === 'buy' && prevReserved > executionTotal) {
          const diff = round2(prevReserved - executionTotal);
          await releaseReservedCash(tx.userId, diff, { refundToCash: true }).catch(() => {});
        }
        settled.push(escalated);
      }
      continue;
    }

    const claimed = await Transaction.findOneAndUpdate(
      { _id: tx._id, status: 'pending', pendingKind: 'limit' },
      {
        $set: {
          status: 'approved',
          pendingKind: 'none',
          price: executionPrice,
          totalAmount: executionTotal,
          executedAt: new Date(),
          gateReason: `Limit ${tx.type} filled at $${executionPrice.toFixed(2)} (limit $${tx.limitPrice.toFixed(2)})`,
        },
      },
      { returnDocument: 'after' }
    );
    if (!claimed) continue;

    if (claimed.type === 'buy') {
      const priceDiffRefund = round2(tx.totalAmount - executionTotal);
      await releaseReservedCash(claimed.userId, tx.totalAmount, { refundToCash: false });
      if (priceDiffRefund > 0) {
        await creditCash(claimed.userId, priceDiffRefund);
      }
      await applyBuyToHolding(claimed.userId, claimed.symbol, claimed.quantity, executionTotal);
    } else {
      const realizedPnl = await settleReservedSellHolding(
        claimed.userId,
        claimed.symbol,
        claimed.quantity,
        executionTotal
      );
      claimed.realizedPnl = realizedPnl;
      await claimed.save();
      await creditCash(claimed.userId, executionTotal);
    }
    settled.push(claimed);
  }

  return settled;
}
