import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, TrendingDown, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { formatCompactNumber, formatCurrency, formatPercent } from '../utils/format';

const RANGE_OPTIONS = [
  { label: '7D', days: 7 },
  { label: '1M', days: 30 },
  { label: '3M', days: 90 },
  { label: '1Y', days: 365 },
];

export default function StockCard({ symbol, data }) {
  const { isInWatchlist, addToWatchlist, removeFromWatchlist, token } = useAuth();
  const [watchlistLoading, setWatchlistLoading] = useState(false);
  const [chartData, setChartData] = useState([]);
  const [chartDays, setChartDays] = useState(30);
  const [chartLoading, setChartLoading] = useState(false);
  const gradientId = useId();

  const inWatchlist = isInWatchlist(symbol);
  const price = Number(data?.price ?? 0);
  const change = Number(data?.change ?? 0);
  const changePercent = Number(data?.changePercent ?? 0);
  const isPositive = change >= 0;

  const accentHex = isPositive ? '#10b981' : '#ef4444';
  const changeColor = isPositive
    ? 'text-emerald-600 dark:text-emerald-400'
    : 'text-red-600 dark:text-red-400';
  const changeBg = isPositive
    ? 'bg-emerald-500/10 border-emerald-500/20'
    : 'bg-red-500/10 border-red-500/20';

  const stats = [
    { label: 'Open', value: formatCurrency(data?.open) },
    { label: 'Day High', value: formatCurrency(data?.high) },
    { label: 'Day Low', value: formatCurrency(data?.low) },
    { label: 'Prev Close', value: formatCurrency(data?.previousClose) },
    { label: 'Volume', value: data?.volume ? formatCompactNumber(data.volume) : '—' },
  ];

  useEffect(() => {
    let active = true;
    const fetchChart = async () => {
      setChartLoading(true);
      try {
        const res = await api.get(`/stocks/history/${symbol}?days=${chartDays}`);
        if (active) setChartData(res.data || []);
      } catch {
        if (active) setChartData([]);
      } finally {
        if (active) setChartLoading(false);
      }
    };
    fetchChart();
    return () => {
      active = false;
    };
  }, [symbol, chartDays]);

  const toggleWatchlist = async () => {
    setWatchlistLoading(true);
    try {
      if (inWatchlist) await removeFromWatchlist(symbol);
      else await addToWatchlist(symbol);
    } finally {
      setWatchlistLoading(false);
    }
  };

  const sourceLabel =
    data?.source === 'twelvedata'
      ? 'TwelveData Live'
      : data?.source === 'finnhub'
        ? 'Finnhub Live'
        : data?.source === 'yahoo'
          ? 'Live Market Feed'
          : 'Simulated Market Feed';

  return (
    <section
      aria-label={`${symbol} Quote and Price Chart`}
      className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {symbol}
            </h2>
            {data?.exchange && (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                {data.exchange}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                data?.source && data.source !== 'simulated'
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              {data?.source && data.source !== 'simulated' && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              )}
              {sourceLabel}
            </span>
            {token && (
              <button
                type="button"
                onClick={toggleWatchlist}
                disabled={watchlistLoading}
                aria-pressed={inWatchlist}
                aria-label={inWatchlist ? `Remove ${symbol} from watchlist` : `Add ${symbol} to watchlist`}
                title={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Star
                  className={`w-5 h-5 ${
                    inWatchlist
                      ? 'text-amber-400 fill-amber-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {data?.name || symbol}
            {data?.sector ? ` · ${data.sector}` : ''}
          </p>
        </div>

        <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold border ${changeBg} ${changeColor}`}>
          {isPositive ? (
            <TrendingUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <TrendingDown className="w-4 h-4" aria-hidden="true" />
          )}
          <span className="font-mono-num">{formatPercent(changePercent)}</span>
        </div>
      </div>

      {/* Price */}
      <div className="flex flex-wrap items-baseline gap-3 mb-6">
        <span className="text-4xl font-bold font-mono-num text-slate-900 dark:text-white">
          {formatCurrency(price)}
        </span>
        <span className={`text-base font-semibold font-mono-num ${changeColor}`}>
          {formatCurrency(change, { signed: true })} today
        </span>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 rounded-xl p-3"
          >
            <p className="text-slate-500 dark:text-slate-400 text-[11px] font-medium uppercase tracking-wider">
              {stat.label}
            </p>
            <p className="text-slate-900 dark:text-white font-semibold font-mono-num text-sm mt-1">
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Chart */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Historical Price Action
          </p>
          <div role="tablist" aria-label="Chart range" className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.days}
                type="button"
                role="tab"
                aria-selected={chartDays === opt.days}
                onClick={() => setChartDays(opt.days)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  chartDays === opt.days
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {chartLoading ? (
          <div className="h-56 flex items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-950/40">
            <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : chartData.length === 0 ? (
          <div className="h-56 flex items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-950/40 text-sm text-slate-500">
            Price history unavailable for {symbol}.
          </div>
        ) : (
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={accentHex} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={accentHex} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.18} vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11 }}
                  stroke="#64748b"
                  axisLine={false}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fontSize: 11 }}
                  stroke="#64748b"
                  axisLine={false}
                  tickLine={false}
                  width={62}
                  tickFormatter={(v) => `$${Number(v).toFixed(0)}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: '0.75rem',
                    color: '#f1f5f9',
                    fontSize: '12px',
                  }}
                  formatter={(value) => [formatCurrency(value), 'Close']}
                />
                <Area
                  type="monotone"
                  dataKey="price"
                  stroke={accentHex}
                  fill={`url(#${gradientId})`}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Quick trade links */}
      {token && (
        <div className="flex flex-col sm:flex-row gap-3">
          <Link
            to={`/transactions?symbol=${encodeURIComponent(symbol)}&side=buy`}
            className="flex-1 text-center bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2.5 rounded-xl transition-colors text-sm"
          >
            Buy {symbol}
          </Link>
          <Link
            to={`/transactions?symbol=${encodeURIComponent(symbol)}&side=sell`}
            className="flex-1 text-center bg-red-600 hover:bg-red-500 text-white font-semibold py-2.5 rounded-xl transition-colors text-sm"
          >
            Sell {symbol}
          </Link>
        </div>
      )}
    </section>
  );
}
