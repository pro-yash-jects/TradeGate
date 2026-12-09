import axios from 'axios';
import { AppError } from '../utils/AppError.js';
import { round2 } from '../utils/money.js';

export const TICKER_UNIVERSE = [
  { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', sector: 'Technology', basePrice: 228.5 },
  { symbol: 'MSFT', name: 'Microsoft Corporation', exchange: 'NASDAQ', sector: 'Technology', basePrice: 432.2 },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ', sector: 'Semiconductors', basePrice: 138.4 },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', exchange: 'NASDAQ', sector: 'Communication', basePrice: 179.8 },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', exchange: 'NASDAQ', sector: 'Consumer Discretionary', basePrice: 212.6 },
  { symbol: 'META', name: 'Meta Platforms Inc.', exchange: 'NASDAQ', sector: 'Communication', basePrice: 594.3 },
  { symbol: 'TSLA', name: 'Tesla Inc.', exchange: 'NASDAQ', sector: 'Automotive', basePrice: 342.1 },
  { symbol: 'AMD', name: 'Advanced Micro Devices Inc.', exchange: 'NASDAQ', sector: 'Semiconductors', basePrice: 146.7 },
  { symbol: 'NFLX', name: 'Netflix Inc.', exchange: 'NASDAQ', sector: 'Communication', basePrice: 874.5 },
  { symbol: 'JPM', name: 'JPMorgan Chase & Co.', exchange: 'NYSE', sector: 'Financials', basePrice: 241.9 },
  { symbol: 'V', name: 'Visa Inc.', exchange: 'NYSE', sector: 'Financials', basePrice: 311.4 },
  { symbol: 'MA', name: 'Mastercard Incorporated', exchange: 'NYSE', sector: 'Financials', basePrice: 522.8 },
  { symbol: 'DIS', name: 'The Walt Disney Company', exchange: 'NYSE', sector: 'Communication', basePrice: 112.4 },
  { symbol: 'BA', name: 'The Boeing Company', exchange: 'NYSE', sector: 'Industrials', basePrice: 162.3 },
  { symbol: 'INTC', name: 'Intel Corporation', exchange: 'NASDAQ', sector: 'Semiconductors', basePrice: 24.85 },
  { symbol: 'CRM', name: 'Salesforce Inc.', exchange: 'NYSE', sector: 'Technology', basePrice: 334.6 },
  { symbol: 'ORCL', name: 'Oracle Corporation', exchange: 'NYSE', sector: 'Technology', basePrice: 184.2 },
  { symbol: 'WMT', name: 'Walmart Inc.', exchange: 'NYSE', sector: 'Consumer Staples', basePrice: 91.75 },
  { symbol: 'COST', name: 'Costco Wholesale Corporation', exchange: 'NASDAQ', sector: 'Consumer Staples', basePrice: 948.1 },
  { symbol: 'LLY', name: 'Eli Lilly and Company', exchange: 'NYSE', sector: 'Healthcare', basePrice: 812.4 },
  { symbol: 'UNH', name: 'UnitedHealth Group Inc.', exchange: 'NYSE', sector: 'Healthcare', basePrice: 589.6 },
  { symbol: 'XOM', name: 'Exxon Mobil Corporation', exchange: 'NYSE', sector: 'Energy', basePrice: 118.9 },
  { symbol: 'COIN', name: 'Coinbase Global Inc.', exchange: 'NASDAQ', sector: 'Financials', basePrice: 274.5 },
  { symbol: 'PLTR', name: 'Palantir Technologies Inc.', exchange: 'NYSE', sector: 'Technology', basePrice: 64.2 },
  { symbol: 'UBER', name: 'Uber Technologies Inc.', exchange: 'NYSE', sector: 'Industrials', basePrice: 73.8 },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', exchange: 'NYSE Arca', sector: 'ETF', basePrice: 598.4 },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', exchange: 'NASDAQ', sector: 'ETF', basePrice: 514.2 },
  { symbol: 'DIA', name: 'SPDR Dow Jones Industrial ETF', exchange: 'NYSE Arca', sector: 'ETF', basePrice: 441.6 },
];

export const MOVER_SYMBOLS = ['AAPL', 'NVDA', 'MSFT', 'GOOGL', 'AMZN', 'TSLA', 'META', 'SPY'];

const UNIVERSE_MAP = new Map(TICKER_UNIVERSE.map((t) => [t.symbol, t]));
const SYMBOL_REGEX = /^[A-Z]{1,6}(\.[A-Z]{1,2})?$/;

const QUOTE_TTL_MS = 20_000;
const HISTORY_TTL_MS = 180_000;

const quoteCache = new Map();
const historyCache = new Map();
const inFlightQuotes = new Map();
const inFlightHistory = new Map();

let httpClient = axios;

export function setMarketHttpClient(customClient) {
  httpClient = customClient || axios;
}

export function clearMarketCache() {
  quoteCache.clear();
  historyCache.clear();
  inFlightQuotes.clear();
  inFlightHistory.clear();
}

export function normalizeSymbol(rawSymbol) {
  const symbol = String(rawSymbol || '').trim().toUpperCase();
  if (!symbol || !SYMBOL_REGEX.test(symbol)) {
    throw new AppError('Invalid stock ticker symbol', 400, 'INVALID_SYMBOL');
  }
  return symbol;
}

function hashString(str) {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededUnit(seed) {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

function getMetadata(symbol) {
  const known = UNIVERSE_MAP.get(symbol);
  if (known) return known;
  const h = hashString(symbol);
  return {
    symbol,
    name: `${symbol} Corp.`,
    exchange: h % 2 === 0 ? 'NASDAQ' : 'NYSE',
    sector: 'Equities',
    basePrice: round2(35 + (h % 450) + (h % 97) / 100),
  };
}

export function getActiveProviderMode() {
  const configured = (process.env.MARKET_PROVIDER || 'auto').toLowerCase();
  if (configured === 'simulated') return 'simulated';
  if (configured === 'twelvedata') return process.env.TWELVE_KEY ? 'twelvedata' : 'simulated';
  if (configured === 'finnhub') return process.env.FINNHUB_KEY ? 'finnhub' : 'simulated';
  if (process.env.TWELVE_KEY) return 'twelvedata';
  if (process.env.FINNHUB_KEY) return 'finnhub';
  return 'simulated';
}

export function generateSimulatedQuote(rawSymbol, nowMs = Date.now()) {
  const symbol = normalizeSymbol(rawSymbol);
  const meta = getMetadata(symbol);
  const h = hashString(symbol);
  // Deterministic 20-second bucket so prices tick subtly without wild jumps
  const bucket = Math.floor(nowMs / 20_000);
  const dayBucket = Math.floor(nowMs / 86_400_000);

  const dayDrift = (seededUnit(h + dayBucket) - 0.48) * 0.036;
  const microTick = (seededUnit(h + bucket) - 0.5) * 0.008;
  const previousClose = round2(meta.basePrice * (1 + (seededUnit(h + dayBucket - 1) - 0.5) * 0.02));
  const price = round2(Math.max(1, previousClose * (1 + dayDrift + microTick)));
  const open = round2(previousClose * (1 + (seededUnit(h + dayBucket + 11) - 0.5) * 0.01));
  const spread = Math.max(0.25, price * 0.012);
  const high = round2(Math.max(price, open, previousClose) + spread * seededUnit(h + bucket + 3));
  const low = round2(Math.max(0.5, Math.min(price, open, previousClose) - spread * seededUnit(h + bucket + 7)));
  const change = round2(price - previousClose);
  const changePercent = previousClose > 0 ? round2((change / previousClose) * 100) : 0;
  const volume = Math.floor(4_000_000 + (h % 45) * 1_150_000 + seededUnit(bucket + h) * 850_000);

  return {
    symbol,
    name: meta.name,
    exchange: meta.exchange,
    sector: meta.sector,
    price,
    change,
    changePercent,
    open,
    high,
    low,
    previousClose,
    volume,
    source: 'simulated',
    updatedAt: new Date(nowMs).toISOString(),
  };
}

export function generateSimulatedHistory(rawSymbol, days = 30, currentPriceOverride = null) {
  const symbol = normalizeSymbol(rawSymbol);
  const meta = getMetadata(symbol);
  const h = hashString(symbol);
  const count = Math.min(Math.max(Number(days) || 30, 5), 365);
  const targetEndPrice = currentPriceOverride || generateSimulatedQuote(symbol).price;

  // Generate random walk backwards/forwards then anchor final bar to current price
  const rawCloses = [meta.basePrice];
  for (let i = 1; i < count; i += 1) {
    const step = (seededUnit(h + i * 31) - 0.485) * 0.032;
    rawCloses.push(Math.max(1, rawCloses[i - 1] * (1 + step)));
  }
  const scale = targetEndPrice / rawCloses[rawCloses.length - 1];

  const today = new Date();
  const points = [];
  for (let i = 0; i < count; i += 1) {
    const dt = new Date(today);
    dt.setUTCDate(today.getUTCDate() - (count - 1 - i));
    const close = i === count - 1 ? round2(targetEndPrice) : round2(rawCloses[i] * scale);
    const prev = i === 0 ? round2(close * 0.995) : points[i - 1].close;
    const wiggle = Math.max(0.15, close * 0.011);
    const high = round2(Math.max(close, prev) + wiggle * seededUnit(h + i * 7));
    const low = round2(Math.max(0.5, Math.min(close, prev) - wiggle * seededUnit(h + i * 13)));
    const volume = Math.floor(3_500_000 + seededUnit(h + i * 19) * 32_000_000);
    points.push({
      date: dt.toISOString().slice(0, 10),
      open: prev,
      high,
      low,
      close,
      price: close,
      volume,
    });
  }
  return points;
}

export function normalizeTwelveDataQuote(symbol, data) {
  if (!data || data.status === 'error' || !data.close) {
    return null;
  }
  const meta = getMetadata(symbol);
  const price = round2(parseFloat(data.close));
  const previousClose = round2(parseFloat(data.previous_close || data.close));
  const change = data.change !== undefined ? round2(parseFloat(data.change)) : round2(price - previousClose);
  const changePercent = data.percent_change !== undefined
    ? round2(parseFloat(data.percent_change))
    : previousClose > 0 ? round2((change / previousClose) * 100) : 0;

  if (!Number.isFinite(price) || price <= 0) return null;

  return {
    symbol,
    name: data.name || meta.name,
    exchange: data.exchange || meta.exchange,
    sector: meta.sector,
    price,
    change,
    changePercent,
    open: round2(parseFloat(data.open || price)),
    high: round2(parseFloat(data.high || price)),
    low: round2(parseFloat(data.low || price)),
    previousClose,
    volume: Number.isFinite(Number(data.volume)) ? Number(data.volume) : 0,
    source: 'twelvedata',
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeFinnhubQuote(symbol, data) {
  if (!data || !Number.isFinite(data.c) || (data.c === 0 && data.h === 0 && data.l === 0)) {
    return null;
  }
  const meta = getMetadata(symbol);
  const price = round2(data.c);
  const previousClose = round2(data.pc || data.c);
  const change = Number.isFinite(data.d) ? round2(data.d) : round2(price - previousClose);
  const changePercent = Number.isFinite(data.dp)
    ? round2(data.dp)
    : previousClose > 0 ? round2((change / previousClose) * 100) : 0;

  return {
    symbol,
    name: meta.name,
    exchange: meta.exchange,
    sector: meta.sector,
    price,
    change,
    changePercent,
    open: round2(data.o || price),
    high: round2(data.h || price),
    low: round2(data.l || price),
    previousClose,
    volume: 0,
    source: 'finnhub',
    updatedAt: new Date().toISOString(),
  };
}

async function fetchLiveQuote(symbol, provider) {
  if (provider === 'twelvedata') {
    const resp = await httpClient.get('https://api.twelvedata.com/quote', {
      params: { symbol, apikey: process.env.TWELVE_KEY },
      timeout: 5000,
    });
    return normalizeTwelveDataQuote(symbol, resp.data);
  }
  if (provider === 'finnhub') {
    const resp = await httpClient.get('https://finnhub.io/api/v1/quote', {
      params: { symbol, token: process.env.FINNHUB_KEY },
      timeout: 5000,
    });
    return normalizeFinnhubQuote(symbol, resp.data);
  }
  return null;
}

async function fetchLiveHistory(symbol, days, provider) {
  if (provider === 'twelvedata') {
    const resp = await httpClient.get('https://api.twelvedata.com/time_series', {
      params: {
        symbol,
        interval: '1day',
        outputsize: Math.min(Math.max(days, 5), 365),
        apikey: process.env.TWELVE_KEY,
      },
      timeout: 6000,
    });
    const values = resp.data?.values;
    if (!Array.isArray(values) || values.length === 0) return null;
    return values
      .slice()
      .reverse()
      .map((bar) => {
        const close = round2(parseFloat(bar.close));
        return {
          date: String(bar.datetime).slice(0, 10),
          open: round2(parseFloat(bar.open || close)),
          high: round2(parseFloat(bar.high || close)),
          low: round2(parseFloat(bar.low || close)),
          close,
          price: close,
          volume: Number(bar.volume) || 0,
        };
      });
  }
  return null;
}

export async function getQuote(rawSymbol, { bypassCache = false } = {}) {
  const symbol = normalizeSymbol(rawSymbol);
  const now = Date.now();

  if (!bypassCache) {
    const cached = quoteCache.get(symbol);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    if (inFlightQuotes.has(symbol)) {
      return inFlightQuotes.get(symbol);
    }
  }

  const work = (async () => {
    const provider = getActiveProviderMode();
    let quote = null;

    if (provider !== 'simulated') {
      try {
        quote = await fetchLiveQuote(symbol, provider);
      } catch {
        quote = null;
      }
    }

    if (!quote) {
      quote = generateSimulatedQuote(symbol, now);
    }

    quoteCache.set(symbol, { value: quote, expiresAt: Date.now() + QUOTE_TTL_MS });
    return quote;
  })();

  if (!bypassCache) {
    inFlightQuotes.set(symbol, work);
  }

  try {
    return await work;
  } finally {
    inFlightQuotes.delete(symbol);
  }
}

export async function getBatchQuotes(rawSymbols = []) {
  const unique = [];
  const seen = new Set();
  for (const s of rawSymbols) {
    try {
      const sym = normalizeSymbol(s);
      if (!seen.has(sym)) {
        seen.add(sym);
        unique.push(sym);
      }
    } catch {
      // Skip invalid symbol entries in batch queries
    }
  }

  const entries = await Promise.all(
    unique.map(async (sym) => {
      const quote = await getQuote(sym);
      return [sym, quote];
    })
  );

  return Object.fromEntries(entries);
}

export async function getHistory(rawSymbol, days = 30) {
  const symbol = normalizeSymbol(rawSymbol);
  const safeDays = Math.min(Math.max(parseInt(days, 10) || 30, 5), 365);
  const cacheKey = `${symbol}:${safeDays}`;
  const now = Date.now();

  const cached = historyCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  if (inFlightHistory.has(cacheKey)) {
    return inFlightHistory.get(cacheKey);
  }

  const work = (async () => {
    const provider = getActiveProviderMode();
    let history = null;

    if (provider === 'twelvedata') {
      try {
        history = await fetchLiveHistory(symbol, safeDays, provider);
      } catch {
        history = null;
      }
    }

    if (!history) {
      const quote = await getQuote(symbol);
      history = generateSimulatedHistory(symbol, safeDays, quote.price);
    }

    historyCache.set(cacheKey, { value: history, expiresAt: Date.now() + HISTORY_TTL_MS });
    return history;
  })();

  inFlightHistory.set(cacheKey, work);
  try {
    return await work;
  } finally {
    inFlightHistory.delete(cacheKey);
  }
}

export function searchTickers(rawQuery = '') {
  const q = String(rawQuery || '').trim().toUpperCase();
  if (!q) {
    return TICKER_UNIVERSE.slice(0, 8).map(({ symbol, name, exchange, sector }) => ({
      symbol,
      name,
      exchange,
      sector,
    }));
  }

  const matches = TICKER_UNIVERSE.filter(
    (t) => t.symbol.includes(q) || t.name.toUpperCase().includes(q) || t.sector.toUpperCase().includes(q)
  ).slice(0, 8);

  if (matches.length === 0 && SYMBOL_REGEX.test(q)) {
    const meta = getMetadata(q);
    return [{ symbol: meta.symbol, name: meta.name, exchange: meta.exchange, sector: meta.sector }];
  }

  return matches.map(({ symbol, name, exchange, sector }) => ({
    symbol,
    name,
    exchange,
    sector,
  }));
}

export async function getMarketMovers() {
  const quotesMap = await getBatchQuotes(MOVER_SYMBOLS);
  return MOVER_SYMBOLS.map((sym) => quotesMap[sym]).filter(Boolean);
}
