import { User } from '../models/User.js';
import { Holding } from '../models/Holding.js';
import { Transaction } from '../models/Transaction.js';
import { AppError } from '../utils/AppError.js';
import { INITIAL_PAPER_CAPITAL, round2 } from '../utils/money.js';
import { getBatchQuotes } from './marketDataService.js';

export async function getPortfolioSummary(userId) {
  const user = await User.findById(userId).select(
    'firstName lastName email role cashBalance reservedCash initialCapital watchList'
  );
  if (!user) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  const [rawHoldings, pendingOrdersCount] = await Promise.all([
    Holding.find({ userId }).sort({ symbol: 1 }),
    Transaction.countDocuments({ userId, status: 'pending' }),
  ]);

  const activeHoldings = rawHoldings.filter(
    (h) => h.quantity > 0 || h.reservedQuantity > 0
  );
  const allSymbols = activeHoldings.map((h) => h.symbol);
  const quotes = allSymbols.length > 0 ? await getBatchQuotes(allSymbols) : {};

  let holdingsValue = 0;
  let totalCostBasis = 0;
  let dayPnl = 0;
  const totalRealizedPnl = round2(
    rawHoldings.reduce((acc, h) => acc + (h.realizedPnl || 0), 0)
  );

  const holdings = activeHoldings.map((h) => {
    const ownedQuantity = h.quantity + h.reservedQuantity;
    const quote = quotes[h.symbol];
    const currentPrice = quote ? quote.price : h.avgBuyPrice;
    const marketValue = round2(ownedQuantity * currentPrice);
    const costBasis = round2(h.totalCostBasis);
    const unrealizedPnl = round2(marketValue - costBasis);
    const unrealizedPnlPercent = costBasis > 0 ? round2((unrealizedPnl / costBasis) * 100) : 0;
    const positionDayPnl = quote ? round2(ownedQuantity * quote.change) : 0;

    holdingsValue += marketValue;
    totalCostBasis += costBasis;
    dayPnl += positionDayPnl;

    return {
      symbol: h.symbol,
      name: quote?.name || h.symbol,
      sector: quote?.sector || 'Equities',
      quantity: h.quantity,
      reservedQuantity: h.reservedQuantity,
      ownedQuantity,
      avgBuyPrice: round2(h.avgBuyPrice),
      currentPrice: round2(currentPrice),
      dayChange: quote?.change || 0,
      dayChangePercent: quote?.changePercent || 0,
      marketValue,
      costBasis,
      unrealizedPnl,
      unrealizedPnlPercent,
      realizedPnl: round2(h.realizedPnl || 0),
      source: quote?.source || 'simulated',
    };
  });

  holdingsValue = round2(holdingsValue);
  totalCostBasis = round2(totalCostBasis);
  dayPnl = round2(dayPnl);

  const cashBalance = round2(user.cashBalance);
  const reservedCash = round2(user.reservedCash);
  const totalCash = round2(cashBalance + reservedCash);
  const totalEquity = round2(totalCash + holdingsValue);
  const totalUnrealizedPnl = round2(holdingsValue - totalCostBasis);
  const totalUnrealizedPnlPercent =
    totalCostBasis > 0 ? round2((totalUnrealizedPnl / totalCostBasis) * 100) : 0;
  const totalPnl = round2(totalUnrealizedPnl + totalRealizedPnl);
  const initialCapital = round2(user.initialCapital || INITIAL_PAPER_CAPITAL);
  const totalReturnPercent =
    initialCapital > 0 ? round2(((totalEquity - initialCapital) / initialCapital) * 100) : 0;

  const holdingsWithAllocation = holdings.map((h) => ({
    ...h,
    allocationPercent: totalEquity > 0 ? round2((h.marketValue / totalEquity) * 100) : 0,
  }));

  const allocation = [
    ...holdingsWithAllocation.map((h) => ({
      name: h.symbol,
      value: h.marketValue,
      percent: h.allocationPercent,
    })),
    ...(totalCash > 0
      ? [
          {
            name: 'CASH',
            value: totalCash,
            percent: totalEquity > 0 ? round2((totalCash / totalEquity) * 100) : 100,
          },
        ]
      : []),
  ];

  return {
    cashBalance,
    reservedCash,
    totalCash,
    holdingsValue,
    totalEquity,
    totalCostBasis,
    totalUnrealizedPnl,
    totalUnrealizedPnlPercent,
    totalRealizedPnl,
    totalPnl,
    dayPnl,
    initialCapital,
    totalReturnPercent,
    pendingOrdersCount,
    holdings: holdingsWithAllocation,
    allocation,
  };
}
