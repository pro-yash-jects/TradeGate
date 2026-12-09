import { Link } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { formatCurrency, formatPercent } from '../utils/format';

const ALLOCATION_COLORS = ['#10b981', '#0ea5e9', '#8b5cf6', '#f59e0b', '#ec4899', '#64748b'];

export default function HoldingsTable({ holdings = [], allocation = [], onSelectSymbol }) {
  return (
    <div className="grid lg:grid-cols-3 gap-6">
      {/* Holdings Table */}
      <section className="lg:col-span-2 bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 id="holdings-heading" className="text-base font-semibold text-slate-900 dark:text-white">
            Open Positions
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {holdings.length} active {holdings.length === 1 ? 'holding' : 'holdings'}
          </span>
        </div>

        {holdings.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
              You don&apos;t have any open equity positions yet.
            </p>
            <Link
              to="/transactions"
              className="inline-flex items-center px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              Place First Order
            </Link>
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="holdings-heading"
            className="table-scroll-region"
          >
            <table className="w-full text-sm border-separate border-spacing-0">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60">
                  <th scope="col" className="px-5 py-3 font-medium">Symbol</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Shares</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Avg Cost</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Last</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Mkt Value</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Unrealized P&L</th>
                  <th scope="col" className="px-5 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {holdings.map((h) => {
                  const pnlPos = h.unrealizedPnl >= 0;
                  return (
                    <tr
                      key={h.symbol}
                      className="border-t border-slate-100 dark:border-slate-800/80 hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <th scope="row" className="px-5 py-3.5 text-left font-normal">
                        <button
                          type="button"
                          onClick={() => onSelectSymbol?.(h.symbol)}
                          className="text-left cursor-pointer group"
                        >
                          <div className="font-semibold text-slate-900 dark:text-white group-hover:text-emerald-500 transition-colors">
                            {h.symbol}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                            {h.name}
                          </div>
                        </button>
                      </th>
                      <td className="px-4 py-3.5 text-right font-mono-num text-slate-700 dark:text-slate-200">
                        <div>{h.ownedQuantity}</div>
                        {h.reservedQuantity > 0 && (
                          <div className="text-[11px] text-amber-500">
                            {h.reservedQuantity} locked
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num text-slate-600 dark:text-slate-300">
                        {formatCurrency(h.avgBuyPrice)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num text-slate-900 dark:text-white">
                        {formatCurrency(h.currentPrice)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(h.marketValue)}
                      </td>
                      <td className={`px-4 py-3.5 text-right font-mono-num font-medium ${pnlPos ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                        <div>{formatCurrency(h.unrealizedPnl, { signed: true })}</div>
                        <div className="text-xs">{formatPercent(h.unrealizedPnlPercent)}</div>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          to={`/transactions?symbol=${encodeURIComponent(h.symbol)}&side=sell`}
                          className="inline-flex px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
                        >
                          Trade
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Allocation Chart */}
      <section className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-1">
          Capital Allocation
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          Equities vs. cash &amp; escrow exposure
        </p>

        {allocation.length === 0 ? (
          <p className="text-sm text-slate-400 py-10 text-center">No allocation data yet.</p>
        ) : (
          <>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={allocation}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={72}
                    paddingAngle={2}
                  >
                    {allocation.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={
                          entry.name === 'CASH'
                            ? '#475569'
                            : ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length]
                        }
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: '0.75rem',
                      color: '#f1f5f9',
                      fontSize: '12px',
                    }}
                    formatter={(value) => formatCurrency(value)}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <ul className="space-y-2 mt-3">
              {allocation.map((item, idx) => (
                <li key={item.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor:
                          item.name === 'CASH'
                            ? '#475569'
                            : ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length],
                      }}
                    />
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {item.name}
                    </span>
                  </div>
                  <div className="font-mono-num text-slate-500 dark:text-slate-400">
                    {item.percent.toFixed(1)}% · {formatCurrency(item.value)}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
