import { RiskPolicy } from '../models/RiskPolicy.js';
import { AppError } from '../utils/AppError.js';
import { formatUsd, round2 } from '../utils/money.js';

export async function getOrCreatePolicy() {
  let policy = await RiskPolicy.findOne({ key: 'default' });
  if (!policy) {
    try {
      policy = await RiskPolicy.create({ key: 'default' });
    } catch (err) {
      if (err.code === 11000) {
        policy = await RiskPolicy.findOne({ key: 'default' });
      } else {
        throw err;
      }
    }
  }
  return policy;
}

export async function updatePolicy(updates, adminId) {
  await getOrCreatePolicy();
  const allowed = {};
  for (const key of [
    'autoApproveMaxNotional',
    'maxSingleOrderNotional',
    'maxOrderQuantity',
    'gateAllOrders',
    'tradingHalted',
  ]) {
    if (updates[key] !== undefined) {
      allowed[key] = updates[key];
    }
  }
  allowed.updatedBy = adminId;

  return RiskPolicy.findOneAndUpdate(
    { key: 'default' },
    { $set: allowed },
    { returnDocument: 'after', runValidators: true }
  );
}

/**
 * Pure risk evaluation engine deciding whether an order executes immediately,
 * rests as a limit order, queues for compliance review, or is rejected by policy.
 */
export function evaluateOrderRisk({
  type,
  orderType = 'market',
  quantity,
  marketPrice,
  limitPrice = null,
  policy,
}) {
  if (policy.tradingHalted) {
    throw new AppError(
      'Trading is temporarily halted by TradeGate Risk Operations.',
      403,
      'TRADING_HALTED'
    );
  }

  if (quantity > policy.maxOrderQuantity) {
    throw new AppError(
      `Order quantity ${quantity} exceeds single-order limit of ${policy.maxOrderQuantity} shares.`,
      400,
      'RISK_LIMIT_QUANTITY'
    );
  }

  let effectivePrice = round2(marketPrice);
  let limitResting = false;
  let marketableLimitNote = '';

  if (orderType === 'limit') {
    if (!Number.isFinite(limitPrice) || limitPrice <= 0) {
      throw new AppError('A positive limitPrice is required for limit orders.', 400, 'INVALID_LIMIT_PRICE');
    }
    const cleanLimit = round2(limitPrice);
    if (type === 'buy') {
      if (cleanLimit >= marketPrice) {
        effectivePrice = round2(marketPrice);
        marketableLimitNote = `Marketable limit buy (limit ${formatUsd(cleanLimit)} >= market ${formatUsd(marketPrice)}) filled at ${formatUsd(effectivePrice)}`;
      } else {
        effectivePrice = cleanLimit;
        limitResting = true;
      }
    } else if (type === 'sell') {
      if (cleanLimit <= marketPrice) {
        effectivePrice = round2(marketPrice);
        marketableLimitNote = `Marketable limit sell (limit ${formatUsd(cleanLimit)} <= market ${formatUsd(marketPrice)}) filled at ${formatUsd(effectivePrice)}`;
      } else {
        effectivePrice = cleanLimit;
        limitResting = true;
      }
    }
  }

  const totalAmount = round2(quantity * effectivePrice);

  if (totalAmount > policy.maxSingleOrderNotional) {
    throw new AppError(
      `Order notional ${formatUsd(totalAmount)} exceeds maximum allowed order size of ${formatUsd(policy.maxSingleOrderNotional)}.`,
      400,
      'RISK_LIMIT_NOTIONAL'
    );
  }

  if (limitResting) {
    const comparator = type === 'buy' ? '<=' : '>=';
    return {
      executionMode: 'queue_limit',
      status: 'pending',
      pendingKind: 'limit',
      effectivePrice,
      totalAmount,
      gateReason: `Resting limit ${type} queued: waiting for market ${comparator} ${formatUsd(effectivePrice)} (submitted at ${formatUsd(marketPrice)})`,
    };
  }

  if (policy.gateAllOrders) {
    return {
      executionMode: 'queue_compliance',
      status: 'pending',
      pendingKind: 'compliance',
      effectivePrice,
      totalAmount,
      gateReason: marketableLimitNote
        ? `Compliance Gate active (${marketableLimitNote})`
        : 'Compliance Gate active: all orders require administrator approval',
    };
  }

  if (totalAmount > policy.autoApproveMaxNotional) {
    return {
      executionMode: 'queue_compliance',
      status: 'pending',
      pendingKind: 'compliance',
      effectivePrice,
      totalAmount,
      gateReason: marketableLimitNote
        ? `Compliance Gate: ${marketableLimitNote}; notional ${formatUsd(totalAmount)} exceeds ${formatUsd(policy.autoApproveMaxNotional)}`
        : `Compliance Gate: notional ${formatUsd(totalAmount)} exceeds ${formatUsd(policy.autoApproveMaxNotional)} auto-approval limit`,
    };
  }

  return {
    executionMode: 'execute_now',
    status: 'approved',
    pendingKind: 'none',
    effectivePrice,
    totalAmount,
    gateReason: marketableLimitNote || 'Auto-executed within TradeGate risk limits',
  };
}
