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
  const existing = await Holding.findOne({ userId, symbol });
  if (!existing) {
    try {
      return await Holding.create({
        userId,
        symbol,
        quantity,
        reservedQuantity: 0,
        avgBuyPrice: round4(totalAmount / quantity),
        totalCostBasis: round2(totalAmount),
        realizedPnl: 0,
      });
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
  }

  const updated = await Holding.findOneAndUpdate(
    { userId, symbol },
    {
      $inc: {
        quantity,
        totalCostBasis: round2(totalAmount),
      },
    },
    { returnDocument: 'after' }
  );

  const owned = updated.quantity + updated.reservedQuantity;
  updated.totalCostBasis = round2(updated.totalCostBasis);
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
    {
      $set: {
        totalCostBasis: metrics.newTotalCostBasis,
        avgBuyPrice: metrics.newAvgBuyPrice,
      },
      $inc: {
        realizedPnl: metrics.realizedPnl,
      },
    }
  );

  return metrics.realizedPnl;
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
    {
      $set: {
        totalCostBasis: metrics.newTotalCostBasis,
        avgBuyPrice: metrics.newAvgBuyPrice,
      },
      $inc: {
        realizedPnl: metrics.realizedPnl,
      },
    }
  );

  return metrics.realizedPnl;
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
      const debited = await User.findOneAndUpdate(
        { _id: userId, status: 'active', cashBalance: { $gte: totalAmount } },
        { $inc: { cashBalance: -totalAmount } },
        { returnDocument: 'after' }
      );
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
        // Compensation rollback if post-debit write fails
        await User.findByIdAndUpdate(userId, { $inc: { cashBalance: totalAmount } });
        if (err.code === 11000 && clientOrderId) {
          const dup = await Transaction.findOne({ userId, clientOrderId });
          if (dup) return { transaction: dup, idempotentHit: true };
        }
        throw err;
      }
    }

    // Pending buy: move funds from cashBalance to reservedCash escrow
    const reserved = await User.findOneAndUpdate(
      { _id: userId, status: 'active', cashBalance: { $gte: totalAmount } },
      { $inc: { cashBalance: -totalAmount, reservedCash: totalAmount } },
      { returnDocument: 'after' }
    );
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
      await User.findByIdAndUpdate(userId, {
        $inc: { cashBalance: totalAmount, reservedCash: -totalAmount },
      });
      if (err.code === 11000 && clientOrderId) {
        const dup = await Transaction.findOne({ userId, clientOrderId });
        if (dup) return { transaction: dup, idempotentHit: true };
      }
      throw err;
    }
  }

  // SELL order
  if (status === 'approved') {
    const realizedPnl = await settleInstantSellHolding(userId, symbol, quantity, totalAmount);
    try {
      await User.findByIdAndUpdate(userId, { $inc: { cashBalance: totalAmount } });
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

  if (claimed.type === 'buy') {
    await User.findOneAndUpdate(
      { _id: claimed.userId, reservedCash: { $gte: claimed.totalAmount } },
      { $inc: { cashBalance: claimed.totalAmount, reservedCash: -claimed.totalAmount } }
    );
  } else {
    await Holding.findOneAndUpdate(
      { userId: claimed.userId, symbol: claimed.symbol, reservedQuantity: { $gte: claimed.quantity } },
      { $inc: { quantity: claimed.quantity, reservedQuantity: -claimed.quantity } }
    );
  }

  return claimed;
}

/**
 * Admin reviews a pending order (approve or reject) with atomic settlement or refund.
 */
export async function reviewOrder({ adminId, transactionId, status, reviewNote = '' }) {
  if (!['approved', 'rejected'].includes(status)) {
    throw new AppError('Review status must be "approved" or "rejected"', 400, 'INVALID_REVIEW_STATUS');
  }

  const now = new Date();
  const claimed = await Transaction.findOneAndUpdate(
    { _id: transactionId, status: 'pending' },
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
    throw new AppError(`Order already finalized with status "${existing.status}"`, 409, 'ORDER_ALREADY_FINALIZED');
  }

  if (status === 'approved') {
    if (claimed.type === 'buy') {
      const released = await User.findOneAndUpdate(
        { _id: claimed.userId, reservedCash: { $gte: claimed.totalAmount } },
        { $inc: { reservedCash: -claimed.totalAmount } },
        { returnDocument: 'after' }
      );
      if (!released) {
        throw new AppError('Reserved funds inconsistent during settlement', 500, 'ESCROW_MISMATCH');
      }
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
      await User.findByIdAndUpdate(claimed.userId, { $inc: { cashBalance: claimed.totalAmount } });
    }
  } else {
    // Rejected: release escrow back to user
    if (claimed.type === 'buy') {
      await User.findOneAndUpdate(
        { _id: claimed.userId, reservedCash: { $gte: claimed.totalAmount } },
        { $inc: { cashBalance: claimed.totalAmount, reservedCash: -claimed.totalAmount } }
      );
    } else {
      await Holding.findOneAndUpdate(
        { userId: claimed.userId, symbol: claimed.symbol, reservedQuantity: { $gte: claimed.quantity } },
        { $inc: { quantity: claimed.quantity, reservedQuantity: -claimed.quantity } }
      );
    }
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
    const quote = await getQuote(tx.symbol);
    const priceMet =
      tx.type === 'buy' ? quote.price <= tx.limitPrice : quote.price >= tx.limitPrice;
    if (!priceMet) continue;

    const executionPrice = quote.price;
    const executionTotal = round2(tx.quantity * executionPrice);

    if (policy.gateAllOrders || executionTotal > policy.autoApproveMaxNotional) {
      // Price triggered, escalate to Compliance Gate
      const escalated = await Transaction.findOneAndUpdate(
        { _id: tx._id, status: 'pending', pendingKind: 'limit' },
        {
          $set: {
            pendingKind: 'compliance',
            gateReason: `Limit triggered at $${executionPrice.toFixed(2)}; queued for Compliance Gate`,
          },
        },
        { returnDocument: 'after' }
      );
      if (escalated) settled.push(escalated);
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
          gateReason: `Limit ${tx.type} filled at $${executionPrice.toFixed(2)}`,
        },
      },
      { returnDocument: 'after' }
    );
    if (!claimed) continue;

    if (claimed.type === 'buy') {
      const priceDiffRefund = round2(tx.totalAmount - executionTotal);
      await User.findOneAndUpdate(
        { _id: claimed.userId, reservedCash: { $gte: tx.totalAmount } },
        {
          $inc: {
            reservedCash: -tx.totalAmount,
            ...(priceDiffRefund > 0 ? { cashBalance: priceDiffRefund } : {}),
          },
        }
      );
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
      await User.findByIdAndUpdate(claimed.userId, { $inc: { cashBalance: executionTotal } });
    }
    settled.push(claimed);
  }

  return settled;
}
