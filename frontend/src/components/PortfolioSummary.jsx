import { Briefcase, DollarSign, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { formatCurrency, formatPercent } from '../utils/format';

export default function PortfolioSummary({ portfolio }) {
  if (!portfolio) return null;

  const totalUnrealized = portfolio.totalUnrealizedPnl || 0;
  const totalRealized = portfolio.totalRealizedPnl || 0;
  const totalReturnPct = portfolio.totalReturnPercent || 0;

  const cards = [
    {
      label: 'Total Portfolio Value',
      value: formatCurrency(portfolio.totalEquity),
      sub: `${formatPercent(totalReturnPct)} overall return`,
      subTone: totalReturnPct >= 0 ? 'text-emerald-500' : 'text-red-500',
      icon: Briefcase,
    },
    {
      label: 'Available Buying Power',
      value: formatCurrency(portfolio.cashBalance),
      sub:
        portfolio.reservedCash > 0
          ? `${formatCurrency(portfolio.reservedCash)} in escrow`
          : 'Ready for instant execution',
      subTone: 'text-slate-500 dark:text-slate-400',
      icon: Wallet,
    },
    {
      label: 'Unrealized P&L',
      value: formatCurrency(totalUnrealized, { signed: true }),
      sub: `${formatPercent(portfolio.totalUnrealizedPnlPercent || 0)} across ${portfolio.holdings?.length || 0} position(s)`,
      subTone: totalUnrealized >= 0 ? 'text-emerald-500' : 'text-red-500',
      valueTone: totalUnrealized >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400',
      icon: totalUnrealized >= 0 ? TrendingUp : TrendingDown,
    },
    {
      label: 'Realized P&L',
      value: formatCurrency(totalRealized, { signed: true }),
      sub:
        portfolio.pendingOrdersCount > 0
          ? `${portfolio.pendingOrdersCount} pending order(s)`
          : `Holdings value ${formatCurrency(portfolio.holdingsValue)}`,
      subTone: 'text-slate-500 dark:text-slate-400',
      valueTone: totalRealized >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400',
      icon: DollarSign,
    },
  ];

  return (
    <section aria-label="Portfolio summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {card.label}
              </span>
              <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                <Icon className="w-4 h-4" aria-hidden="true" />
              </div>
            </div>
            <p className={`text-2xl font-bold font-mono-num ${card.valueTone || 'text-slate-900 dark:text-white'}`}>
              {card.value}
            </p>
            <p className={`text-xs font-medium mt-1.5 ${card.subTone}`}>
              {card.sub}
            </p>
          </div>
        );
      })}
    </section>
  );
}
