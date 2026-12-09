import test from 'node:test';
import assert from 'node:assert/strict';

import {
  clearMarketCache,
  getQuote,
  getHistory,
  normalizeFinnhubQuote,
  normalizeSymbol,
  normalizeTwelveDataQuote,
  normalizeYahooHistory,
  normalizeYahooQuote,
  searchTickers,
  setMarketHttpClient,
} from '../services/marketDataService.js';
import { evaluateOrderRisk } from '../services/riskGateService.js';
import {
  computeBuyHoldingMetrics,
  computeSellHoldingMetrics,
} from '../services/tradingService.js';

test('normalizeSymbol trims, uppercases, and rejects invalid symbols', () => {
  assert.equal(normalizeSymbol(' aapl '), 'AAPL');
  assert.equal(normalizeSymbol('brk.b'), 'BRK.B');
  assert.throws(() => normalizeSymbol(''), { statusCode: 400 });
  assert.throws(() => normalizeSymbol('BAD$SYM!'), { statusCode: 400 });
});

test('marketDataService normalizes TwelveData and Finnhub payloads accurately', () => {
  const td = normalizeTwelveDataQuote('AAPL', {
    close: '225.40',
    open: '222.00',
    high: '226.10',
    low: '221.50',
    previous_close: '221.00',
    change: '4.40',
    percent_change: '1.99',
    volume: '31000000',
  });
  assert.equal(td.price, 225.4);
  assert.equal(td.previousClose, 221);
  assert.equal(td.source, 'twelvedata');

  assert.equal(
    normalizeTwelveDataQuote('AAPL', { status: 'error', code: 429, message: 'rate limit' }),
    null
  );

  const fh = normalizeFinnhubQuote('NVDA', {
    c: 140.25,
    d: 2.25,
    dp: 1.63,
    o: 138.5,
    h: 141.0,
    l: 137.9,
    pc: 138.0,
  });
  assert.equal(fh.price, 140.25);
  assert.equal(fh.changePercent, 1.63);
  assert.equal(fh.source, 'finnhub');

  assert.equal(normalizeFinnhubQuote('BAD', { c: 0, h: 0, l: 0 }), null);

  const yahooPayload = {
    chart: {
      result: [
        {
          meta: {
            symbol: 'META',
            shortName: 'Meta Platforms, Inc.',
            fullExchangeName: 'NasdaqGS',
            regularMarketPrice: 660.62,
            regularMarketDayHigh: 669.3,
            regularMarketDayLow: 655.2,
            regularMarketVolume: 16800672,
            regularMarketTime: 1796763601,
          },
          timestamp: [1796653800, 1796740200],
          indicators: {
            quote: [
              {
                open: [638.06, 659.97],
                high: [659.18, 669.3],
                low: [637.32, 655.2],
                close: [650.6, 660.62],
                volume: [15804100, 16818800],
              },
            ],
          },
        },
      ],
    },
  };
  const yq = normalizeYahooQuote('META', yahooPayload);
  assert.equal(yq.price, 660.62);
  assert.equal(yq.previousClose, 650.6);
  assert.equal(yq.change, 10.02);
  assert.equal(yq.changePercent, 1.54);
  assert.equal(yq.exchange, 'NASDAQ');
  assert.equal(yq.source, 'yahoo');

  const yh = normalizeYahooHistory(yahooPayload, 10);
  assert.equal(yh.length, 2);
  assert.equal(yh[1].price, 660.62);
});

test('marketDataService coalesces concurrent requests and caches quotes', async () => {
  clearMarketCache();
  const prevProvider = process.env.MARKET_PROVIDER;
  const prevKey = process.env.TWELVE_KEY;
  process.env.MARKET_PROVIDER = 'twelvedata';
  process.env.TWELVE_KEY = 'demo-test-key';

  let upstreamCalls = 0;
  setMarketHttpClient({
    async get() {
      upstreamCalls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return {
        data: {
          close: '199.50',
          open: '197.00',
          high: '200.00',
          low: '196.50',
          previous_close: '196.00',
        },
      };
    },
  });

  try {
    const [q1, q2, q3] = await Promise.all([
      getQuote('MSFT'),
      getQuote('MSFT'),
      getQuote('msft'),
    ]);
    assert.equal(upstreamCalls, 1);
    assert.equal(q1.price, 199.5);
    assert.equal(q2.price, 199.5);
    assert.equal(q3.source, 'twelvedata');

    const q4 = await getQuote('MSFT');
    assert.equal(upstreamCalls, 1);
    assert.equal(q4.price, 199.5);
  } finally {
    setMarketHttpClient(null);
    clearMarketCache();
    process.env.MARKET_PROVIDER = prevProvider;
    process.env.TWELVE_KEY = prevKey;
  }
});

test('marketDataService falls back to realistic simulated quote & history when upstream fails', async () => {
  clearMarketCache();
  const prevProvider = process.env.MARKET_PROVIDER;
  const prevKey = process.env.TWELVE_KEY;
  process.env.MARKET_PROVIDER = 'twelvedata';
  process.env.TWELVE_KEY = 'broken-key';

  setMarketHttpClient({
    async get() {
      throw new Error('Upstream 429');
    },
  });

  try {
    const quote = await getQuote('AAPL');
    assert.equal(quote.symbol, 'AAPL');
    assert.equal(quote.source, 'simulated');
    assert.ok(quote.price > 0);

    const history = await getHistory('AAPL', 14);
    assert.equal(history.length, 14);
    assert.equal(history[history.length - 1].close, quote.price);
  } finally {
    setMarketHttpClient(null);
    clearMarketCache();
    process.env.MARKET_PROVIDER = prevProvider;
    process.env.TWELVE_KEY = prevKey;
  }
});

test('marketDataService throws 404 when live provider reports symbol not found', async () => {
  clearMarketCache();
  const prevProvider = process.env.MARKET_PROVIDER;
  process.env.MARKET_PROVIDER = 'yahoo';

  setMarketHttpClient({
    async get() {
      const err = new Error('Not Found');
      err.response = { status: 404 };
      throw err;
    },
  });

  try {
    await assert.rejects(() => getQuote('ZZZZZ'), { statusCode: 404, code: 'SYMBOL_NOT_FOUND' });
  } finally {
    setMarketHttpClient(null);
    clearMarketCache();
    process.env.MARKET_PROVIDER = prevProvider;
  }
});

test('searchTickers matches company names, symbols, and unknown valid tickers', async () => {
  const prevProvider = process.env.MARKET_PROVIDER;
  process.env.MARKET_PROVIDER = 'simulated';
  try {
    const nvidiaMatches = await searchTickers('nvidia');
    assert.ok(nvidiaMatches.some((item) => item.symbol === 'NVDA'));

    const customMatches = await searchTickers('SNOW');
    assert.equal(customMatches[0].symbol, 'SNOW');
  } finally {
    process.env.MARKET_PROVIDER = prevProvider;
  }
});

test('evaluateOrderRisk enforces halt, notional gate, and limit marketability', () => {
  const basePolicy = {
    autoApproveMaxNotional: 10000,
    maxSingleOrderNotional: 50000,
    maxOrderQuantity: 1000,
    gateAllOrders: false,
    tradingHalted: false,
  };

  // Auto-executed small market order
  const small = evaluateOrderRisk({
    type: 'buy',
    orderType: 'market',
    quantity: 10,
    marketPrice: 200,
    policy: basePolicy,
  });
  assert.equal(small.status, 'approved');
  assert.equal(small.executionMode, 'execute_now');
  assert.equal(small.totalAmount, 2000);

  // Compliance-gated large market order
  const large = evaluateOrderRisk({
    type: 'buy',
    orderType: 'market',
    quantity: 100,
    marketPrice: 150,
    policy: basePolicy,
  });
  assert.equal(large.status, 'pending');
  assert.equal(large.pendingKind, 'compliance');

  // Resting limit buy below market
  const restingLimit = evaluateOrderRisk({
    type: 'buy',
    orderType: 'limit',
    quantity: 10,
    marketPrice: 200,
    limitPrice: 185,
    policy: basePolicy,
  });
  assert.equal(restingLimit.status, 'pending');
  assert.equal(restingLimit.pendingKind, 'limit');
  assert.equal(restingLimit.effectivePrice, 185);

  // Marketable limit buy at or above market executes immediately at marketPrice
  const marketableLimit = evaluateOrderRisk({
    type: 'buy',
    orderType: 'limit',
    quantity: 10,
    marketPrice: 200,
    limitPrice: 205,
    policy: basePolicy,
  });
  assert.equal(marketableLimit.status, 'approved');
  assert.equal(marketableLimit.effectivePrice, 200);

  // Halted market
  assert.throws(
    () =>
      evaluateOrderRisk({
        type: 'buy',
        orderType: 'market',
        quantity: 1,
        marketPrice: 100,
        policy: { ...basePolicy, tradingHalted: true },
      }),
    { statusCode: 403 }
  );

  // Exceeds hard notional limit
  assert.throws(
    () =>
      evaluateOrderRisk({
        type: 'buy',
        orderType: 'market',
        quantity: 500,
        marketPrice: 200,
        policy: basePolicy,
      }),
    { statusCode: 400 }
  );
});

test('cost basis & realized PnL math handles weighted averages, partial sells, and full exits', () => {
  const afterBuy1 = computeBuyHoldingMetrics(null, 10, 1000);
  assert.equal(afterBuy1.newAvgBuyPrice, 100);
  assert.equal(afterBuy1.newTotalCostBasis, 1000);

  const afterBuy2 = computeBuyHoldingMetrics(
    { quantity: 10, reservedQuantity: 0, totalCostBasis: 1000 },
    10,
    1400
  );
  assert.equal(afterBuy2.newAvgBuyPrice, 120);
  assert.equal(afterBuy2.newTotalCostBasis, 2400);

  const partialSell = computeSellHoldingMetrics(
    { quantity: 20, reservedQuantity: 0, totalCostBasis: 2400, avgBuyPrice: 120 },
    5,
    750 // sold 5 @ $150 vs $120 cost -> +$150 realized
  );
  assert.equal(partialSell.realizedPnl, 150);
  assert.equal(partialSell.newTotalCostBasis, 1800);
  assert.equal(partialSell.newAvgBuyPrice, 120);

  const fullExit = computeSellHoldingMetrics(
    { quantity: 15, reservedQuantity: 0, totalCostBasis: 1800, avgBuyPrice: 120 },
    15,
    1650 // sold 15 @ $110 -> -$150 realized
  );
  assert.equal(fullExit.realizedPnl, -150);
  assert.equal(fullExit.newTotalCostBasis, 0);
  assert.equal(fullExit.newAvgBuyPrice, 0);
});
