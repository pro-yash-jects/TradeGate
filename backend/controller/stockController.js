import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import {
  getBatchQuotes,
  getHistory,
  getMarketMovers,
  getQuote,
  normalizeSymbol,
  searchTickers,
} from '../services/marketDataService.js';

export const searchTickersHandler = async (req, res) => {
  const q = req.query.q || '';
  const results = await searchTickers(q);
  res.status(200).json({ results });
};

export const searchStock = async (req, res) => {
  const quote = await getQuote(req.params.symbol);
  res.status(200).json(quote);
};

export const getBatchQuotesHandler = async (req, res) => {
  const raw = String(req.query.symbols || '');
  const symbols = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 25);

  if (symbols.length === 0) {
    return res.status(200).json({ quotes: {} });
  }

  const quotes = await getBatchQuotes(symbols);
  res.status(200).json({ quotes });
};

export const getStockHistory = async (req, res) => {
  const days = req.query.days ? Number(req.query.days) : 30;
  const history = await getHistory(req.params.symbol, days);
  res.status(200).json(history);
};

export const getMarketMoversHandler = async (req, res) => {
  const movers = await getMarketMovers();
  res.status(200).json({ movers });
};

export const getWatchlist = async (req, res) => {
  const user = await User.findById(req.user.id).select('watchList');
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }
  res.status(200).json({ watchList: user.watchList || [] });
};

export const addToWatchlist = async (req, res) => {
  const symbol = normalizeSymbol(req.body.symbol);
  const user = await User.findByIdAndUpdate(
    req.user.id,
    { $addToSet: { watchList: symbol } },
    { returnDocument: 'after' }
  ).select('watchList');

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  res.status(200).json({
    message: 'Added to watchlist',
    watchList: user.watchList || [],
  });
};

export const removeFromWatchlist = async (req, res) => {
  const symbol = normalizeSymbol(req.params.symbol);
  const user = await User.findByIdAndUpdate(
    req.user.id,
    { $pull: { watchList: symbol } },
    { returnDocument: 'after' }
  ).select('watchList');

  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  res.status(200).json({
    message: 'Removed from watchlist',
    watchList: user.watchList || [],
  });
};
