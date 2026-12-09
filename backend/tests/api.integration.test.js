import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import bcrypt from 'bcrypt';

process.env.NODE_ENV = 'test';
process.env.MARKET_PROVIDER = 'simulated';
process.env.JWT_SECRET = 'integration-test-jwt-secret-key';

import { createApp } from '../app.js';
import { User } from '../models/User.js';
import { Holding } from '../models/Holding.js';
import { Transaction } from '../models/Transaction.js';
import { RiskPolicy } from '../models/RiskPolicy.js';
import { clearMarketCache } from '../services/marketDataService.js';
import { seedDatabase } from '../scripts/seed.js';

let mongod;
let app;

async function createUserAndLogin({
  firstName = 'Test',
  lastName = 'Trader',
  email,
  password = 'Password123!',
  role = 'user',
  cashBalance = 100000,
}) {
  const hashedPassword = await bcrypt.hash(password, 4);
  const user = await User.create({
    firstName,
    lastName,
    email,
    password: hashedPassword,
    role,
    cashBalance,
    initialCapital: cashBalance,
  });

  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email, password });

  assert.equal(loginRes.status, 200);
  return { user, token: loginRes.body.token };
}

describe('TradeGate API Integration Tests', () => {
  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    app = createApp();
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
  });

  beforeEach(async () => {
    clearMarketCache();
    await Promise.all([
      User.deleteMany({}),
      Holding.deleteMany({}),
      Transaction.deleteMany({}),
      RiskPolicy.deleteMany({}),
    ]);
  });

  test('GET /api/health and /api/docs/openapi.json report healthy state', async () => {
    const health = await request(app).get('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'ok');
    assert.equal(health.body.db, 'connected');

    const docs = await request(app).get('/api/docs/openapi.json');
    assert.equal(docs.status, 200);
    assert.equal(docs.body.openapi, '3.0.3');
  });

  test('auth signup, duplicate 409, login, /me, and RBAC enforcement', async () => {
    const signupRes = await request(app)
      .post('/api/auth/signup')
      .send({
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ADA@example.com',
        password: 'Password123!',
      });
    assert.equal(signupRes.status, 201);
    assert.equal(signupRes.body.userData.email, 'ada@example.com');
    assert.equal(signupRes.body.userData.role, 'user');
    assert.equal(signupRes.body.userData.cashBalance, 100000);
    assert.equal(signupRes.body.userData.password, undefined);

    const dupRes = await request(app)
      .post('/api/auth/signup')
      .send({
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
        password: 'Password123!',
      });
    assert.equal(dupRes.status, 409);

    const badLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ada@example.com', password: 'WrongPassword' });
    assert.equal(badLogin.status, 401);

    const meNoAuth = await request(app).get('/api/auth/me');
    assert.equal(meNoAuth.status, 401);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${signupRes.body.token}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.email, 'ada@example.com');

    // Trader cannot access admin endpoints
    const forbidden = await request(app)
      .get('/api/transactions/all')
      .set('Authorization', `Bearer ${signupRes.body.token}`);
    assert.equal(forbidden.status, 403);
  });

  test('stocks search, quote, history, and watchlist persistence', async () => {
    const { token } = await createUserAndLogin({ email: 'watch@example.com' });

    const quoteRes = await request(app).get('/api/stocks/search/AAPL');
    assert.equal(quoteRes.status, 200);
    assert.equal(quoteRes.body.symbol, 'AAPL');
    assert.ok(quoteRes.body.price > 0);

    const historyRes = await request(app).get('/api/stocks/history/AAPL?days=7');
    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.body.length, 7);

    const addWatch = await request(app)
      .post('/api/stocks/watchlist')
      .set('Authorization', `Bearer ${token}`)
      .send({ symbol: 'nvda' });
    assert.equal(addWatch.status, 200);
    assert.deepEqual(addWatch.body.watchList, ['NVDA']);

    const delWatch = await request(app)
      .delete('/api/stocks/watchlist/NVDA')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(delWatch.status, 200);
    assert.deepEqual(delWatch.body.watchList, []);
  });

  test('auto-executed buy & sell accurately update cashBalance, holdings, and portfolio PnL', async () => {
    const { token } = await createUserAndLogin({ email: 'pnl@example.com' });

    const quoteRes = await request(app).get('/api/stocks/search/AAPL');
    const aaplPrice = quoteRes.body.price;

    // Buy 10 shares (~$2,285 < $10,000 gate -> auto-executed)
    const buyRes = await request(app)
      .post('/api/transactions/buy')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'order-buy-1')
      .send({ symbol: 'AAPL', quantity: 10, orderType: 'market' });
    assert.equal(buyRes.status, 201);
    assert.equal(buyRes.body.transaction.status, 'approved');
    assert.equal(buyRes.body.transaction.price, aaplPrice);

    // Idempotent retry does not create a second trade
    const buyRetry = await request(app)
      .post('/api/transactions/buy')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'order-buy-1')
      .send({ symbol: 'AAPL', quantity: 10, orderType: 'market' });
    assert.equal(buyRetry.status, 200);
    assert.equal(buyRetry.body.idempotentHit, true);

    // Sell 4 shares
    const sellRes = await request(app)
      .post('/api/transactions/sell')
      .set('Authorization', `Bearer ${token}`)
      .send({ symbol: 'AAPL', quantity: 4, orderType: 'market' });
    assert.equal(sellRes.status, 201);
    assert.equal(sellRes.body.transaction.status, 'approved');
    assert.equal(sellRes.body.transaction.realizedPnl, 0);

    const portfolio = await request(app)
      .get('/api/transactions/portfolio')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(portfolio.status, 200);
    assert.equal(portfolio.body.holdings.length, 1);
    assert.equal(portfolio.body.holdings[0].ownedQuantity, 6);
    assert.equal(portfolio.body.totalEquity, 100000);
  });

  test('compliance gate escrow: approve settles holding & double-approve fails; reject refunds cash', async () => {
    const trader = await createUserAndLogin({ email: 'escrow@example.com' });
    const admin = await createUserAndLogin({ email: 'admin@example.com', role: 'admin' });

    const quoteRes = await request(app).get('/api/stocks/search/MSFT');
    const msftPrice = quoteRes.body.price;
    const qty = 35; // > $15,000 -> exceeds default $10,000 auto-approve gate
    const expectedNotional = Math.round(qty * msftPrice * 100) / 100;

    // 1. Place high-value buy -> queued in pending with reservedCash
    const buy1 = await request(app)
      .post('/api/transactions/buy')
      .set('Authorization', `Bearer ${trader.token}`)
      .send({ symbol: 'MSFT', quantity: qty });
    assert.equal(buy1.status, 201);
    assert.equal(buy1.body.transaction.status, 'pending');
    assert.equal(buy1.body.transaction.pendingKind, 'compliance');

    const meAfterPending = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${trader.token}`);
    assert.equal(meAfterPending.body.user.reservedCash, expectedNotional);
    assert.equal(
      Math.round((meAfterPending.body.user.cashBalance + meAfterPending.body.user.reservedCash) * 100) / 100,
      100000
    );

    // 2. Admin approves
    const approveRes = await request(app)
      .patch(`/api/transactions/${buy1.body.transaction._id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'approved', reviewNote: 'Verified compliance limit' });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.transaction.status, 'approved');

    // Second approval attempt is rejected cleanly
    const doubleApprove = await request(app)
      .patch(`/api/transactions/${buy1.body.transaction._id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'approved' });
    assert.equal(doubleApprove.status, 409);

    // 3. Second high-value buy -> admin rejects -> cash refunded
    const buy2 = await request(app)
      .post('/api/transactions/buy')
      .set('Authorization', `Bearer ${trader.token}`)
      .send({ symbol: 'MSFT', quantity: qty });
    assert.equal(buy2.status, 201);

    const rejectRes = await request(app)
      .patch(`/api/transactions/${buy2.body.transaction._id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'rejected', reviewNote: 'Concentrated position' });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.body.transaction.status, 'rejected');

    const meAfterReject = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${trader.token}`);
    assert.equal(meAfterReject.body.user.reservedCash, 0);
  });

  test('concurrent buy orders cannot overspend cashBalance', async () => {
    const quoteRes = await request(app).get('/api/stocks/search/INTC');
    const intcPrice = quoteRes.body.price;
    const qty = 200; // ~ $4,970
    const orderCost = Math.round(qty * intcPrice * 100) / 100;
    const startingCash = Math.round(orderCost * 1.4 * 100) / 100; // Enough for ONE order, NOT two

    const trader = await createUserAndLogin({
      email: 'race@example.com',
      cashBalance: startingCash,
    });

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/transactions/buy')
        .set('Authorization', `Bearer ${trader.token}`)
        .send({ symbol: 'INTC', quantity: qty }),
      request(app)
        .post('/api/transactions/buy')
        .set('Authorization', `Bearer ${trader.token}`)
        .send({ symbol: 'INTC', quantity: qty }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    assert.deepEqual(statuses, [201, 400]);

    const freshUser = await User.findById(trader.user._id);
    assert.ok(freshUser.cashBalance >= 0);
    assert.equal(Math.round((startingCash - orderCost) * 100) / 100, Math.round(freshUser.cashBalance * 100) / 100);
  });

  test('limit order cancellation unlocks reserved shares and admin policy toggles halt trading', async () => {
    const trader = await createUserAndLogin({ email: 'limit@example.com' });
    const otherTrader = await createUserAndLogin({ email: 'other@example.com' });
    const admin = await createUserAndLogin({ email: 'ops@example.com', role: 'admin' });

    // Buy 5 shares of AAPL first
    await request(app)
      .post('/api/transactions/buy')
      .set('Authorization', `Bearer ${trader.token}`)
      .send({ symbol: 'AAPL', quantity: 5 });

    // Place resting limit sell well above market
    const sellLimit = await request(app)
      .post('/api/transactions/sell')
      .set('Authorization', `Bearer ${trader.token}`)
      .send({ symbol: 'AAPL', quantity: 5, orderType: 'limit', limitPrice: 999 });
    assert.equal(sellLimit.status, 201);
    assert.equal(sellLimit.body.transaction.status, 'pending');
    assert.equal(sellLimit.body.transaction.pendingKind, 'limit');

    // Admin cannot manually approve an untriggered resting limit order
    const forceApproveLimit = await request(app)
      .patch(`/api/transactions/${sellLimit.body.transaction._id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'approved' });
    assert.equal(forceApproveLimit.status, 409);
    assert.equal(forceApproveLimit.body.code, 'LIMIT_ORDER_NOT_TRIGGERED');

    // Other trader cannot cancel someone else's order
    const forbiddenCancel = await request(app)
      .post(`/api/transactions/${sellLimit.body.transaction._id}/cancel`)
      .set('Authorization', `Bearer ${otherTrader.token}`);
    assert.equal(forbiddenCancel.status, 403);

    // Owner cancels -> shares released
    const cancelRes = await request(app)
      .post(`/api/transactions/${sellLimit.body.transaction._id}/cancel`)
      .set('Authorization', `Bearer ${trader.token}`);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.transaction.status, 'cancelled');

    const holding = await Holding.findOne({ userId: trader.user._id, symbol: 'AAPL' });
    assert.equal(holding.quantity, 5);
    assert.equal(holding.reservedQuantity, 0);

    // Admin enables trading halt
    const haltRes = await request(app)
      .patch('/api/transactions/policy')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ tradingHalted: true });
    assert.equal(haltRes.status, 200);
    assert.equal(haltRes.body.policy.tradingHalted, true);

    const blockedBuy = await request(app)
      .post('/api/transactions/buy')
      .set('Authorization', `Bearer ${trader.token}`)
      .send({ symbol: 'AAPL', quantity: 1 });
    assert.equal(blockedBuy.status, 403);
  });

  test('compliance-gated sell approval settles realizedPnl and admin user management enforces guards', async () => {
    const trader = await createUserAndLogin({ email: 'sellgate@example.com' });
    const admin = await createUserAndLogin({ email: 'superadmin@example.com', role: 'admin' });

    // Set autoApproveMaxNotional higher first so trader buys 100 AAPL cleanly
    await request(app)
      .patch('/api/transactions/policy')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ autoApproveMaxNotional: 50000 });

    await request(app)
      .post('/api/transactions/buy')
      .set('Authorization', `Bearer ${trader.token}`)
      .send({ symbol: 'AAPL', quantity: 100 });

    // Lower autoApproveMaxNotional so selling 60 shares triggers compliance gate
    await request(app)
      .patch('/api/transactions/policy')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ autoApproveMaxNotional: 5000 });

    const gatedSell = await request(app)
      .post('/api/transactions/sell')
      .set('Authorization', `Bearer ${trader.token}`)
      .send({ symbol: 'AAPL', quantity: 60 });
    assert.equal(gatedSell.status, 201);
    assert.equal(gatedSell.body.transaction.status, 'pending');

    const approveSell = await request(app)
      .patch(`/api/transactions/${gatedSell.body.transaction._id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'approved' });
    assert.equal(approveSell.status, 200);
    assert.equal(approveSell.body.transaction.status, 'approved');
    assert.equal(approveSell.body.transaction.realizedPnl, 0);

    // Admin grants $5,000 paper cash and suspends user
    const grantRes = await request(app)
      .patch(`/api/auth/users/${trader.user._id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ grantCash: 5000, status: 'suspended' });
    assert.equal(grantRes.status, 200);
    assert.equal(grantRes.body.user.status, 'suspended');

    // Suspended user token is rejected even on /auth/me
    const blockedMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${trader.token}`);
    assert.equal(blockedMe.status, 403);

    // Admin cannot demote self
    const selfDemote = await request(app)
      .patch(`/api/auth/users/${admin.user._id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'user' });
    assert.equal(selfDemote.status, 400);
  });

  test('seedDatabase creates balanced demo portfolio and is idempotent', async () => {
    const first = await seedDatabase();
    const second = await seedDatabase();
    assert.equal(String(first.trader._id), String(second.trader._id));
    assert.equal(await User.countDocuments(), 2);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'trader@tradegate.io', password: 'Trader@1234' });
    assert.equal(loginRes.status, 200);

    const portfolioRes = await request(app)
      .get('/api/transactions/portfolio')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    assert.equal(portfolioRes.status, 200);
    assert.equal(portfolioRes.body.holdings.length, 3);
    assert.equal(portfolioRes.body.pendingOrdersCount, 2);
  });

  test('resting limit buy auto-fills on /api/transactions fetch when market drops below limit and refunds excess escrow', async () => {
    const trader = await createUserAndLogin({ email: 'limitfill@example.com' });
    const quoteRes = await request(app).get('/api/stocks/search/AAPL');
    const marketPrice = quoteRes.body.price;

    // Place a resting limit buy well below current market
    const restingBuy = await request(app)
      .post('/api/transactions/buy')
      .set('Authorization', `Bearer ${trader.token}`)
      .send({
        symbol: 'AAPL',
        quantity: 4,
        orderType: 'limit',
        limitPrice: Math.round((marketPrice - 15) * 100) / 100,
      });
    assert.equal(restingBuy.status, 201);
    assert.equal(restingBuy.body.transaction.status, 'pending');
    assert.equal(restingBuy.body.transaction.pendingKind, 'limit');

    // Simulate market drop by adjusting limitPrice above current market on the resting order doc
    await Transaction.findByIdAndUpdate(restingBuy.body.transaction._id, {
      limitPrice: Math.round((marketPrice + 10) * 100) / 100,
      totalAmount: Math.round(4 * (marketPrice + 10) * 100) / 100,
    });
    await User.findByIdAndUpdate(trader.user._id, {
      cashBalance: Math.round((100000 - 4 * (marketPrice + 10)) * 100) / 100,
      reservedCash: Math.round(4 * (marketPrice + 10) * 100) / 100,
    });

    // Fetching GET /api/transactions automatically evaluates & fills eligible limit orders
    const txRes = await request(app)
      .get('/api/transactions')
      .set('Authorization', `Bearer ${trader.token}`);
    assert.equal(txRes.status, 200);
    assert.equal(txRes.body[0].status, 'approved');
    assert.equal(txRes.body[0].price, marketPrice);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${trader.token}`);
    assert.equal(me.body.user.reservedCash, 0);
    assert.equal(
      me.body.user.cashBalance,
      Math.round((100000 - 4 * marketPrice) * 100) / 100
    );
  });
});
