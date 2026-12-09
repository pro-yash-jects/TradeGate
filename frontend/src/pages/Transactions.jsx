import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../api/axios';
import ConfirmDialog from '../components/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatDateTime } from '../utils/format';

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'cancelled', label: 'Cancelled' },
];

export default function Transactions() {
  const { refreshUser } = useAuth();
  const [searchParams] = useSearchParams();

  const [transactions, setTransactions] = useState([]);
  const [portfolio, setPortfolio] = useState(null);
  const [policy, setPolicy] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Order ticket state
  const [form, setForm] = useState(() => ({
    symbol: (searchParams.get('symbol') || 'AAPL').toUpperCase(),
    side: searchParams.get('side') === 'sell' ? 'sell' : 'buy',
    orderType: 'market',
    quantity: '5',
    limitPrice: '',
  }));
  const [liveQuote, setLiveQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Filters & dialogs
  const [statusFilter, setStatusFilter] = useState('all');
  const [symbolFilter, setSymbolFilter] = useState('');
  const [confirmState, setConfirmState] = useState({ open: false, kind: null, payload: null });

  const loadTradingData = useCallback(async () => {
    setLoading(true);
    try {
      const [txRes, portRes, policyRes] = await Promise.all([
        api.get('/transactions'),
        api.get('/transactions/portfolio'),
        api.get('/transactions/policy/public'),
      ]);
      setTransactions(txRes.data || []);
      setPortfolio(portRes.data || null);
      setPolicy(policyRes.data || null);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not load trading terminal data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTradingData();
  }, [loadTradingData]);

  // Sync URL query params if navigated from StockCard / HoldingsTable
  useEffect(() => {
    const qSym = searchParams.get('symbol');
    const qSide = searchParams.get('side');
    if (qSym || qSide) {
      setForm((prev) => ({
        ...prev,
        ...(qSym ? { symbol: qSym.toUpperCase() } : {}),
        ...(qSide === 'buy' || qSide === 'sell' ? { side: qSide } : {}),
      }));
    }
  }, [searchParams]);

  // Debounced live quote lookup for the order ticket symbol
  useEffect(() => {
    const sym = form.symbol.trim().toUpperCase();
    if (!sym || !/^[A-Z]{1,6}(\.[A-Z]{1,2})?$/.test(sym)) {
      setLiveQuote(null);
      return;
    }

    const timer = setTimeout(async () => {
      setQuoteLoading(true);
      try {
        const res = await api.get(`/stocks/search/${encodeURIComponent(sym)}`);
        setLiveQuote(res.data);
      } catch {
        setLiveQuote(null);
      } finally {
        setQuoteLoading(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [form.symbol]);

  const ownedHolding = useMemo(() => {
    const sym = form.symbol.trim().toUpperCase();
    return portfolio?.holdings?.find((h) => h.symbol === sym) || null;
  }, [portfolio, form.symbol]);

  const availableCash = portfolio?.cashBalance ?? 0;
  const availableShares = ownedHolding?.quantity ?? 0;
  const qtyNum = Math.max(0, Math.floor(Number(form.quantity) || 0));

  const effectiveUnitPrice =
    form.orderType === 'limit'
      ? Number(form.limitPrice) || liveQuote?.price || 0
      : liveQuote?.price || 0;

  const estimatedTotal = Math.round(qtyNum * effectiveUnitPrice * 100) / 100;

  const riskPreview = useMemo(() => {
    if (policy?.tradingHalted) {
      return {
        tone: 'red',
        text: 'Trading is currently halted by TradeGate Risk Operations.',
        requiresConfirm: false,
      };
    }
    if (!qtyNum || !effectiveUnitPrice) {
      return null;
    }
    if (form.side === 'buy' && estimatedTotal > availableCash) {
      return {
        tone: 'red',
        text: `Insufficient buying power: needs ${formatCurrency(estimatedTotal)}, available ${formatCurrency(availableCash)}.`,
        requiresConfirm: false,
      };
    }
    if (form.side === 'sell' && qtyNum > availableShares) {
      return {
        tone: 'red',
        text: `Insufficient shares: attempting to sell ${qtyNum}, only ${availableShares} available.`,
        requiresConfirm: false,
      };
    }
    if (policy && qtyNum > policy.maxOrderQuantity) {
      return {
        tone: 'red',
        text: `Quantity exceeds single-order cap (${policy.maxOrderQuantity} shares).`,
        requiresConfirm: false,
      };
    }
    if (policy && estimatedTotal > policy.maxSingleOrderNotional) {
      return {
        tone: 'red',
        text: `Order notional exceeds max cap (${formatCurrency(policy.maxSingleOrderNotional)}).`,
        requiresConfirm: false,
      };
    }

    const isRestingLimit =
      form.orderType === 'limit' &&
      liveQuote?.price &&
      ((form.side === 'buy' && Number(form.limitPrice) < liveQuote.price) ||
        (form.side === 'sell' && Number(form.limitPrice) > liveQuote.price));

    if (isRestingLimit) {
      return {
        tone: 'amber',
        text: `Resting Limit Order: reserves ${form.side === 'buy' ? formatCurrency(estimatedTotal) : `${qtyNum} shares`} until price reaches ${formatCurrency(Number(form.limitPrice))}.`,
        requiresConfirm: false,
      };
    }

    if (policy && (policy.gateAllOrders || estimatedTotal > policy.autoApproveMaxNotional)) {
      return {
        tone: 'amber',
        text: `Compliance Gate Hold: exceeds ${formatCurrency(policy.autoApproveMaxNotional)} auto-execution limit. Funds/shares will lock in escrow until Admin review.`,
        requiresConfirm: true,
      };
    }

    return {
      tone: 'emerald',
      text: `Instant Execution: within auto-approval limit (${formatCurrency(policy?.autoApproveMaxNotional ?? 10000)}).`,
      requiresConfirm: false,
    };
  }, [policy, qtyNum, effectiveUnitPrice, form, estimatedTotal, availableCash, availableShares, liveQuote]);

  const executeOrderSubmit = async () => {
    setSubmitting(true);
    setError('');
    setSuccess('');

    const clientOrderId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `tg-${Date.now()}-${Math.random().toString(16).slice(2)}`;

    try {
      const res = await api.post(
        `/transactions/${form.side}`,
        {
          symbol: form.symbol.trim().toUpperCase(),
          quantity: qtyNum,
          orderType: form.orderType,
          ...(form.orderType === 'limit' ? { limitPrice: Number(form.limitPrice) } : {}),
          clientOrderId,
        },
        {
          headers: { 'Idempotency-Key': clientOrderId },
        }
      );

      setSuccess(res.data?.message || 'Order submitted successfully.');
      await Promise.all([loadTradingData(), refreshUser()]);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to submit order.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleOrderFormSubmit = (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (riskPreview?.requiresConfirm) {
      setConfirmState({
        open: true,
        kind: 'submit_gated',
        payload: null,
      });
      return;
    }

    executeOrderSubmit();
  };

  const handleQuickSize = (fraction) => {
    if (form.side === 'buy') {
      if (!effectiveUnitPrice || effectiveUnitPrice <= 0) return;
      const maxShares = Math.floor(availableCash / effectiveUnitPrice);
      const next = Math.max(1, Math.floor(maxShares * fraction));
      setForm((prev) => ({ ...prev, quantity: String(next) }));
    } else {
      const next = Math.max(1, Math.floor(availableShares * fraction));
      setForm((prev) => ({ ...prev, quantity: String(next) }));
    }
  };

  const handleCancelOrder = async (txId) => {
    setError('');
    setSuccess('');
    try {
      const res = await api.post(`/transactions/${txId}/cancel`);
      setSuccess(res.data?.message || 'Pending order cancelled.');
      await Promise.all([loadTradingData(), refreshUser()]);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to cancel pending order.'));
    }
  };

  const handleMatchLimits = async () => {
    setError('');
    setSuccess('');
    try {
      const res = await api.post('/transactions/match-limits');
      setSuccess(res.data?.message || 'Evaluated limit orders.');
      await Promise.all([loadTradingData(), refreshUser()]);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to evaluate open limit orders.'));
    }
  };

  const filteredTransactions = useMemo(() => {
    const symQuery = symbolFilter.trim().toUpperCase();
    return transactions.filter((tx) => {
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
      if (symQuery && !tx.symbol.includes(symQuery)) return false;
      return true;
    });
  }, [transactions, statusFilter, symbolFilter]);

  const exportCsv = () => {
    const header = ['Date', 'Side', 'OrderType', 'Symbol', 'Quantity', 'Price', 'Total', 'Status', 'RealizedPnL', 'GateReason'];
    const rows = filteredTransactions.map((tx) => [
      tx.createdAt || '',
      tx.type,
      tx.orderType || 'market',
      tx.symbol,
      tx.quantity,
      tx.price,
      tx.totalAmount,
      tx.status,
      tx.realizedPnl ?? '',
      `"${String(tx.gateReason || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tradegate-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const statusBadge = (status) => {
    const styles = {
      pending: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
      approved: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
      rejected: 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20',
      cancelled: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
    };
    return styles[status] || styles.pending;
  };

  const hasOpenLimit = transactions.some((t) => t.status === 'pending' && t.pendingKind === 'limit');

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Order Execution &amp; Ledger
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Market &amp; limit orders evaluated through the TradeGate pre-trade risk engine.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <div className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <span className="text-slate-400 block">Available Cash</span>
            <span className="font-mono-num font-bold text-sm text-slate-900 dark:text-white">
              {formatCurrency(availableCash)}
            </span>
          </div>
          {portfolio?.reservedCash > 0 && (
            <div className="px-3.5 py-2 rounded-xl bg-amber-500/5 border border-amber-500/20">
              <span className="text-amber-500 block">Escrow Hold</span>
              <span className="font-mono-num font-bold text-sm text-amber-500">
                {formatCurrency(portfolio.reservedCash)}
              </span>
            </div>
          )}
        </div>
      </div>

      {success && (
        <div
          role="status"
          className="flex items-center gap-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-sm rounded-xl p-4"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-sm rounded-xl p-4"
        >
          <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Order Ticket */}
      <section className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Order Ticket</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {liveQuote
                ? `${liveQuote.name} (${liveQuote.symbol}) · Live Market ${formatCurrency(liveQuote.price)}`
                : quoteLoading
                  ? 'Fetching authoritative quote...'
                  : 'Enter a ticker symbol to fetch market quote'}
            </p>
          </div>

          {form.side === 'sell' && (
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Available to sell:{' '}
              <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                {availableShares} shares
              </span>
            </div>
          )}
        </div>

        <form onSubmit={handleOrderFormSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-4">
            {/* Buy / Sell */}
            <div>
              <span className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Side
              </span>
              <div className="flex rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, side: 'buy' }))}
                  className={`flex-1 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                    form.side === 'buy'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Buy
                </button>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, side: 'sell' }))}
                  className={`flex-1 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                    form.side === 'sell'
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Sell
                </button>
              </div>
            </div>

            {/* Market / Limit */}
            <div>
              <span className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Order Type
              </span>
              <div className="flex rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, orderType: 'market', limitPrice: '' }))}
                  className={`flex-1 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                    form.orderType === 'market'
                      ? 'bg-slate-900 dark:bg-slate-700 text-white'
                      : 'bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Market
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      orderType: 'limit',
                      limitPrice: p.limitPrice || (liveQuote?.price ? String(liveQuote.price) : ''),
                    }))
                  }
                  className={`flex-1 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                    form.orderType === 'limit'
                      ? 'bg-slate-900 dark:bg-slate-700 text-white'
                      : 'bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Limit
                </button>
              </div>
            </div>

            {/* Symbol */}
            <div>
              <label
                htmlFor="order-symbol"
                className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
              >
                Symbol
              </label>
              <input
                id="order-symbol"
                type="text"
                required
                value={form.symbol}
                onChange={(e) => setForm((p) => ({ ...p, symbol: e.target.value.toUpperCase() }))}
                placeholder="AAPL"
                className="w-full bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              />
            </div>

            {/* Quantity */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="order-quantity"
                  className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400"
                >
                  Shares
                </label>
                <div className="flex gap-1">
                  {[
                    { label: '25%', frac: 0.25 },
                    { label: '50%', frac: 0.5 },
                    { label: 'Max', frac: 1 },
                  ].map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => handleQuickSize(q.frac)}
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-emerald-500 cursor-pointer"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
              <input
                id="order-quantity"
                type="number"
                required
                min="1"
                step="1"
                value={form.quantity}
                onChange={(e) => setForm((p) => ({ ...p, quantity: e.target.value }))}
                placeholder="10"
                className="w-full font-mono-num bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              />
            </div>

            {/* Price / Limit Price */}
            <div>
              <label
                htmlFor="order-price"
                className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
              >
                {form.orderType === 'limit' ? 'Limit Price ($)' : 'Market Price ($)'}
              </label>
              {form.orderType === 'limit' ? (
                <input
                  id="order-price"
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={form.limitPrice}
                  onChange={(e) => setForm((p) => ({ ...p, limitPrice: e.target.value }))}
                  placeholder="150.00"
                  className="w-full font-mono-num bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                />
              ) : (
                <div
                  id="order-price"
                  className="w-full font-mono-num bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-700 dark:text-slate-200"
                >
                  {liveQuote ? formatCurrency(liveQuote.price) : '—'}
                </div>
              )}
            </div>

            {/* Submit */}
            <div className="flex items-end">
              <button
                type="submit"
                disabled={submitting || !qtyNum || policy?.tradingHalted}
                className={`w-full py-2.5 rounded-xl font-semibold text-sm text-white transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  form.side === 'buy'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-red-600 hover:bg-red-500'
                }`}
              >
                {submitting
                  ? 'Routing...'
                  : `${form.side === 'buy' ? 'Buy' : 'Sell'} ${estimatedTotal > 0 ? formatCurrency(estimatedTotal) : ''}`}
              </button>
            </div>
          </div>

          {riskPreview && (
            <div
              className={`flex items-start gap-2.5 text-xs font-medium rounded-xl px-4 py-3 border ${
                riskPreview.tone === 'red'
                  ? 'bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400'
                  : riskPreview.tone === 'amber'
                    ? 'bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-400'
                    : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {riskPreview.tone === 'red' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : riskPreview.tone === 'amber' ? (
                <Clock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{riskPreview.text}</span>
            </div>
          )}
        </form>
      </section>

      {/* Order Ledger */}
      <section className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 id="ledger-heading" className="text-lg font-semibold text-slate-900 dark:text-white">
              Order &amp; Execution Ledger
            </h2>
            <div role="tablist" aria-label="Filter transactions by status" className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {STATUS_TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === t.key}
                  onClick={() => setStatusFilter(t.key)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    statusFilter === t.key
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="search"
              aria-label="Filter ledger by symbol"
              value={symbolFilter}
              onChange={(e) => setSymbolFilter(e.target.value)}
              placeholder="Filter symbol..."
              className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
            />
            {hasOpenLimit && (
              <button
                type="button"
                onClick={handleMatchLimits}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Check Limit Fills
              </button>
            )}
            <button
              type="button"
              onClick={exportCsv}
              disabled={filteredTransactions.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export CSV
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center">
            <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No matching orders found. Place an order using the ticket above.
          </div>
        ) : (
          <div tabIndex={0} role="region" aria-labelledby="ledger-heading" className="table-scroll-region">
            <table className="w-full text-sm border-separate border-spacing-0">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60">
                  <th scope="col" className="px-5 py-3 font-medium">Order</th>
                  <th scope="col" className="px-4 py-3 font-medium">Symbol</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Qty</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Price</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Notional</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status &amp; Gate Notes</th>
                  <th scope="col" className="px-4 py-3 font-medium">Submitted</th>
                  <th scope="col" className="px-5 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredTransactions.map((tx) => (
                  <tr
                    key={tx._id}
                    className="border-t border-slate-100 dark:border-slate-800/80 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <th scope="row" className="px-5 py-3.5 text-left font-normal">
                      <span
                        className={`font-bold text-xs px-2 py-0.5 rounded-md ${
                          tx.type === 'buy'
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : 'bg-red-500/10 text-red-600 dark:text-red-400'
                        }`}
                      >
                        {tx.type?.toUpperCase()}
                      </span>
                      <span className="ml-2 text-xs uppercase text-slate-400">
                        {tx.orderType || 'market'}
                      </span>
                    </th>
                    <td className="px-4 py-3.5 font-semibold text-slate-900 dark:text-white">
                      {tx.symbol}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-num text-slate-700 dark:text-slate-200">
                      {tx.quantity}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-num text-slate-700 dark:text-slate-200">
                      {formatCurrency(tx.price)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                      <div>{formatCurrency(tx.totalAmount)}</div>
                      {tx.realizedPnl !== null && tx.realizedPnl !== undefined && (
                        <div
                          className={`text-[11px] font-medium ${
                            tx.realizedPnl >= 0 ? 'text-emerald-500' : 'text-red-500'
                          }`}
                        >
                          P&amp;L {formatCurrency(tx.realizedPnl, { signed: true })}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 max-w-xs">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusBadge(
                          tx.status
                        )}`}
                      >
                        {tx.status}
                      </span>
                      {(tx.reviewNote || tx.gateReason) && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                          {tx.reviewNote || tx.gateReason}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatDateTime(tx.createdAt)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {tx.status === 'pending' ? (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({ open: true, kind: 'cancel_order', payload: tx })
                          }
                          className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-red-600 hover:text-white text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          Cancel
                        </button>
                      ) : (
                        <span className="text-slate-400 text-xs">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmState.open}
        title={
          confirmState.kind === 'cancel_order'
            ? `Cancel pending ${confirmState.payload?.symbol} order?`
            : 'Compliance Gate Review Required'
        }
        description={
          confirmState.kind === 'cancel_order'
            ? `Cancelling this ${confirmState.payload?.type} order for ${confirmState.payload?.quantity} shares of ${confirmState.payload?.symbol} will immediately release your reserved escrow.`
            : `This ${form.side.toUpperCase()} order (${qtyNum} ${form.symbol} · ${formatCurrency(estimatedTotal)}) exceeds the auto-execution threshold. Funds/shares will be held in escrow until an administrator reviews it.`
        }
        confirmLabel={confirmState.kind === 'cancel_order' ? 'Cancel Order' : 'Submit to Compliance Queue'}
        cancelLabel="Keep Editing"
        destructive={confirmState.kind === 'cancel_order'}
        onCancel={() => setConfirmState({ open: false, kind: null, payload: null })}
        onConfirm={() => {
          const { kind, payload } = confirmState;
          setConfirmState({ open: false, kind: null, payload: null });
          if (kind === 'cancel_order' && payload?._id) {
            handleCancelOrder(payload._id);
          } else if (kind === 'submit_gated') {
            executeOrderSubmit();
          }
        }}
      />
    </main>
  );
}
