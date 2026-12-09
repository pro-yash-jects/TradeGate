import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Database,
  Layers,
  Lock,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatPercent } from '../utils/format';

export default function Home() {
  const { user } = useAuth();
  const [movers, setMovers] = useState([]);

  useEffect(() => {
    let active = true;
    api
      .get('/stocks/movers')
      .then((res) => {
        if (active) setMovers(res.data.movers || []);
      })
      .catch(() => {
        if (active) setMovers([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const features = [
    {
      icon: Activity,
      title: 'Resilient Market Data Pipeline',
      desc: 'Adapter-normalized quote & OHLCV feeds (TwelveData, Finnhub, and deterministic fallback) backed by TTL caching and in-flight request coalescing.',
    },
    {
      icon: Database,
      title: 'Atomic Escrow & Cost-Basis Ledger',
      desc: 'Conditional MongoDB updates reserve cash and shares atomically before order creation, preventing double-spend races and tracking weighted-average P&L.',
    },
    {
      icon: ShieldAlert,
      title: 'Configurable Risk & Compliance Gate',
      desc: 'Automatic risk evaluation routes orders past notional limits into a Compliance Review queue with administrator audit trails and circuit-breaker halts.',
    },
    {
      icon: Layers,
      title: 'Market & Limit Order Execution',
      desc: 'Submit instant market orders or resting limit orders with idempotency keys, cancellation refunds, and live portfolio allocation analytics.',
    },
  ];

  const pipelineSteps = [
    {
      step: '01',
      title: 'Order Ticket & Validation',
      detail: 'Zod schema checks, idempotency keys, and live server-side quote lookup.',
    },
    {
      step: '02',
      title: 'TradeGate Risk Evaluation',
      detail: 'Evaluates trading halt state, order limits, limit price marketability, and notional threshold.',
    },
    {
      step: '03',
      title: 'Atomic Settlement / Escrow',
      detail: 'Auto-executes within risk policy or locks funds/shares in escrow awaiting Admin approval.',
    },
  ];

  return (
    <main className="min-h-[calc(100dvh-4rem)]">
      {/* Live Market Strip */}
      {movers.length > 0 && (
        <div className="border-b border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/50 backdrop-blur-sm">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center gap-6 overflow-x-auto">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
              Market Watch
            </span>
            {movers.map((m) => {
              const pos = m.change >= 0;
              return (
                <Link
                  key={m.symbol}
                  to={user ? `/dashboard?symbol=${m.symbol}` : '/login'}
                  className="flex items-center gap-2 shrink-0 text-xs hover:opacity-80 transition-opacity"
                >
                  <span className="font-bold text-slate-900 dark:text-white">{m.symbol}</span>
                  <span className="font-mono-num text-slate-600 dark:text-slate-300">
                    {formatCurrency(m.price)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 font-mono-num font-semibold ${
                      pos ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {pos ? (
                      <TrendingUp className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <TrendingDown className="w-3 h-3" aria-hidden="true" />
                    )}
                    {formatPercent(m.changePercent)}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/10 via-transparent to-cyan-500/10 pointer-events-none" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28 relative">
          <div className="text-center max-w-3xl mx-auto">
            <div className="inline-flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/20 rounded-full px-4 py-1.5 mb-7">
              <Lock className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
              <span className="text-emerald-600 dark:text-emerald-400 text-xs font-semibold tracking-wide uppercase">
                Risk-Gated Paper Trading &amp; Compliance Engine
              </span>
            </div>

            <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.1]">
              Institutional Order Controls for{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-500 to-teal-400">
                Modern Equities
              </span>
            </h1>

            <p className="mt-6 text-lg text-slate-600 dark:text-slate-400 max-w-2xl mx-auto leading-relaxed">
              Trade US equities with $100,000 in virtual capital, atomic portfolio accounting,
              market &amp; limit execution, and a configurable pre-trade compliance gate.
            </p>

            <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
              {user ? (
                <Link
                  to="/dashboard"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-8 py-3.5 rounded-xl transition-colors"
                >
                  Launch Trading Terminal
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/signup"
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-8 py-3.5 rounded-xl transition-colors"
                  >
                    Open $100k Paper Account
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/login"
                    className="w-full sm:w-auto bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white font-semibold px-8 py-3.5 rounded-xl border border-slate-200 dark:border-slate-700 transition-colors text-center"
                  >
                    Sign In / Demo Access
                  </Link>
                </>
              )}
            </div>
          </div>

          {/* 3-Stage Order Execution Pipeline */}
          <div className="mt-16 grid md:grid-cols-3 gap-4 max-w-5xl mx-auto">
            {pipelineSteps.map((item) => (
              <div
                key={item.step}
                className="bg-white/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 backdrop-blur-sm"
              >
                <span className="font-mono-num text-xs font-bold text-emerald-500">
                  STAGE {item.step}
                </span>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white mt-1">
                  {item.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Architecture Capabilities */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-24">
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <div
                key={f.title}
                className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 hover:border-emerald-500/40 transition-colors"
              >
                <div className="w-11 h-11 bg-emerald-500/10 rounded-xl flex items-center justify-center text-emerald-500 mb-4">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-2">
                  {f.title}
                </h3>
                <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed">
                  {f.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
