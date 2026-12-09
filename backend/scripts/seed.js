import dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { pathToFileURL } from 'url';

import connectDB from '../config/db.js';
import { User } from '../models/User.js';
import { Holding } from '../models/Holding.js';
import { Transaction } from '../models/Transaction.js';
import { getOrCreatePolicy } from '../services/riskGateService.js';
import { INITIAL_PAPER_CAPITAL, round2, round4 } from '../utils/money.js';

dotenv.config();

export async function seedDatabase({ forceReset = false } = {}) {
  await getOrCreatePolicy();

  if (forceReset) {
    await Promise.all([
      Transaction.deleteMany({}),
      Holding.deleteMany({}),
      User.deleteMany({ email: { $in: ['admin@tradegate.io', 'trader@tradegate.io'] } }),
    ]);
  }

  let admin = await User.findOne({ email: 'admin@tradegate.io' });
  if (!admin) {
    admin = await User.create({
      firstName: 'Alex',
      lastName: 'Mercer',
      email: 'admin@tradegate.io',
      password: await bcrypt.hash('Admin@1234', 10),
      role: 'admin',
      cashBalance: INITIAL_PAPER_CAPITAL,
      reservedCash: 0,
      initialCapital: INITIAL_PAPER_CAPITAL,
      watchList: ['SPY', 'QQQ', 'NVDA'],
    });
  }

  let trader = await User.findOne({ email: 'trader@tradegate.io' });
  if (!trader) {
    // Seed realistic historical trades whose accounting balances exactly to $100,000 initial capital:
    // +$100,000 initial
    // -$5,362.50 (25 AAPL @ $214.50)
    // -$5,072.00 (40 NVDA @ $126.80)
    // -$6,270.00 (15 MSFT @ $418.00)
    // -$6,400.00 (20 TSLA @ $320.00) + $6,812.50 (sell 20 TSLA @ $340.625 -> +$412.50 realized PnL)
    // -$13,840.00 reserved for pending Compliance Gate buy (100 NVDA @ $138.40)
    // Remaining cashBalance = 100000 - 5362.50 - 5072.00 - 6270.00 + 412.50 - 13840.00 = 69868.00
    trader = await User.create({
      firstName: 'Jordan',
      lastName: 'Patel',
      email: 'trader@tradegate.io',
      password: await bcrypt.hash('Trader@1234', 10),
      role: 'user',
      cashBalance: 69868.0,
      reservedCash: 13840.0,
      initialCapital: INITIAL_PAPER_CAPITAL,
      watchList: ['AAPL', 'NVDA', 'MSFT', 'TSLA', 'SPY'],
    });

    await Holding.insertMany([
      {
        userId: trader._id,
        symbol: 'AAPL',
        quantity: 25,
        reservedQuantity: 0,
        avgBuyPrice: 214.5,
        totalCostBasis: 5362.5,
        realizedPnl: 0,
      },
      {
        userId: trader._id,
        symbol: 'NVDA',
        quantity: 40,
        reservedQuantity: 0,
        avgBuyPrice: 126.8,
        totalCostBasis: 5072.0,
        realizedPnl: 0,
      },
      {
        userId: trader._id,
        symbol: 'MSFT',
        quantity: 10,
        reservedQuantity: 5, // 5 shares reserved in a pending high-value sell order
        avgBuyPrice: 418.0,
        totalCostBasis: 6270.0,
        realizedPnl: 0,
      },
      {
        userId: trader._id,
        symbol: 'TSLA',
        quantity: 0,
        reservedQuantity: 0,
        avgBuyPrice: 0,
        totalCostBasis: 0,
        realizedPnl: 412.5,
      },
    ]);

    const now = Date.now();
    const hoursAgo = (h) => new Date(now - h * 3600_000);

    await Transaction.insertMany([
      {
        userId: trader._id,
        symbol: 'AAPL',
        type: 'buy',
        orderType: 'market',
        quantity: 25,
        price: 214.5,
        totalAmount: 5362.5,
        status: 'approved',
        pendingKind: 'none',
        gateReason: 'Auto-executed within TradeGate risk limits',
        executedAt: hoursAgo(96),
        createdAt: hoursAgo(96),
      },
      {
        userId: trader._id,
        symbol: 'NVDA',
        type: 'buy',
        orderType: 'market',
        quantity: 40,
        price: 126.8,
        totalAmount: 5072.0,
        status: 'approved',
        pendingKind: 'none',
        gateReason: 'Auto-executed within TradeGate risk limits',
        executedAt: hoursAgo(72),
        createdAt: hoursAgo(72),
      },
      {
        userId: trader._id,
        symbol: 'MSFT',
        type: 'buy',
        orderType: 'market',
        quantity: 15,
        price: 418.0,
        totalAmount: 6270.0,
        status: 'approved',
        pendingKind: 'none',
        gateReason: 'Auto-executed within TradeGate risk limits',
        executedAt: hoursAgo(48),
        createdAt: hoursAgo(48),
      },
      {
        userId: trader._id,
        symbol: 'TSLA',
        type: 'buy',
        orderType: 'market',
        quantity: 20,
        price: 320.0,
        totalAmount: 6400.0,
        status: 'approved',
        pendingKind: 'none',
        gateReason: 'Auto-executed within TradeGate risk limits',
        executedAt: hoursAgo(36),
        createdAt: hoursAgo(36),
      },
      {
        userId: trader._id,
        symbol: 'TSLA',
        type: 'sell',
        orderType: 'market',
        quantity: 20,
        price: round4(6812.5 / 20),
        totalAmount: 6812.5,
        status: 'approved',
        pendingKind: 'none',
        gateReason: 'Auto-executed within TradeGate risk limits',
        realizedPnl: 412.5,
        executedAt: hoursAgo(20),
        createdAt: hoursAgo(20),
      },
      {
        userId: trader._id,
        symbol: 'NVDA',
        type: 'buy',
        orderType: 'market',
        quantity: 100,
        price: 138.4,
        totalAmount: round2(100 * 138.4),
        status: 'pending',
        pendingKind: 'compliance',
        gateReason: 'Compliance Gate: notional $13,840.00 exceeds $10,000.00 auto-approval limit',
        createdAt: hoursAgo(2),
      },
      {
        userId: trader._id,
        symbol: 'MSFT',
        type: 'sell',
        orderType: 'limit',
        quantity: 5,
        limitPrice: 445.0,
        price: 445.0,
        totalAmount: 2225.0,
        status: 'pending',
        pendingKind: 'limit',
        gateReason: 'Limit sell queued: waiting for market >= $445.00',
        createdAt: hoursAgo(1),
      },
    ]);
  }

  return { admin, trader };
}

export async function seedIfEmpty() {
  const userCount = await User.countDocuments();
  if (userCount === 0) {
    await seedDatabase({ forceReset: false });
    console.log('TradeGate demo accounts & sample portfolio seeded.');
  }
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const forceReset = process.argv.includes('--reset');
  connectDB()
    .then(() => seedDatabase({ forceReset }))
    .then(() => {
      console.log('Seed completed cleanly.');
      return mongoose.connection.close();
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
