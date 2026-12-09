import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  DollarSign,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  XCircle,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../api/axios';
import ConfirmDialog from '../components/ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatDateTime } from '../utils/format';

const ADMIN_TABS = [
  { key: 'transactions', label: 'Compliance Queue' },
  { key: 'policy', label: 'Risk Gate Policy' },
  { key: 'users', label: 'User Directory' },
];

export default function AdminPanel() {
  const { user: currentAdmin } = useAuth();
  const [tab, setTab] = useState('transactions');
  const [txFilter, setTxFilter] = useState('all');
  const [transactions, setTransactions] = useState([]);
  const [users, setUsers] = useState([]);
  const [policyForm, setPolicyForm] = useState({
    autoApproveMaxNotional: 10000,
    maxSingleOrderNotional: 250000,
    maxOrderQuantity: 10000,
    gateAllOrders: false,
    tradingHalted: false,
  });

  const [loading, setLoading] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [reviewModal, setReviewModal] = useState({
    open: false,
    tx: null,
    targetStatus: 'approved',
  });

  const loadOverviewData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [txRes, usersRes, policyRes] = await Promise.all([
        api.get('/transactions/all'),
        api.get('/auth/users'),
        api.get('/transactions/policy'),
      ]);
      setTransactions(txRes.data || []);
      setUsers(usersRes.data || []);
      if (policyRes.data) {
        setPolicyForm({
          autoApproveMaxNotional: policyRes.data.autoApproveMaxNotional ?? 10000,
          maxSingleOrderNotional: policyRes.data.maxSingleOrderNotional ?? 250000,
          maxOrderQuantity: policyRes.data.maxOrderQuantity ?? 10000,
          gateAllOrders: Boolean(policyRes.data.gateAllOrders),
          tradingHalted: Boolean(policyRes.data.tradingHalted),
        });
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load compliance console data.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverviewData();
  }, [loadOverviewData]);

  const handleReviewConfirm = async (reviewNote) => {
    const { tx, targetStatus } = reviewModal;
    setReviewModal({ open: false, tx: null, targetStatus: 'approved' });
    if (!tx) return;

    setError('');
    setSuccess('');
    try {
      await api.patch(`/transactions/${tx._id}`, {
        status: targetStatus,
        reviewNote,
      });
      setSuccess(
        `Order ${tx.type.toUpperCase()} ${tx.quantity} ${tx.symbol} ${targetStatus}.`
      );
      await loadOverviewData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to review transaction.'));
    }
  };

  const handlePolicySave = async (e) => {
    e.preventDefault();
    setSavingPolicy(true);
    setError('');
    setSuccess('');
    try {
      await api.patch('/transactions/policy', {
        autoApproveMaxNotional: Number(policyForm.autoApproveMaxNotional),
        maxSingleOrderNotional: Number(policyForm.maxSingleOrderNotional),
        maxOrderQuantity: Number(policyForm.maxOrderQuantity),
        gateAllOrders: policyForm.gateAllOrders,
        tradingHalted: policyForm.tradingHalted,
      });
      setSuccess('TradeGate Risk Policy updated across all order routes.');
      await loadOverviewData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save risk policy.'));
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleUserAction = async (targetUserId, payload, msg) => {
    setError('');
    setSuccess('');
    try {
      await api.patch(`/auth/users/${targetUserId}`, payload);
      setSuccess(msg);
      await loadOverviewData();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to update user account.'));
    }
  };

  const metrics = useMemo(() => {
    const pendingCount = transactions.filter((t) => t.status === 'pending').length;
    const approvedVolume = transactions
      .filter((t) => t.status === 'approved')
      .reduce((sum, t) => sum + (t.totalAmount || 0), 0);
    return {
      pendingCount,
      approvedVolume,
      userCount: users.length,
      threshold: policyForm.autoApproveMaxNotional,
    };
  }, [transactions, users, policyForm.autoApproveMaxNotional]);

  const visibleTransactions = useMemo(() => {
    if (txFilter === 'pending') return transactions.filter((t) => t.status === 'pending');
    return transactions;
  }, [transactions, txFilter]);

  const statusBadge = (status) => {
    const styles = {
      pending: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
      approved: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
      rejected: 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20',
      cancelled: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
    };
    return styles[status] || styles.pending;
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            TradeGate Compliance Console
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Approve escalated orders, manage pre-trade risk thresholds, and oversee trader accounts.
          </p>
        </div>

        {policyForm.tradingHalted && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-red-500 text-xs font-bold uppercase tracking-wider">
            <AlertOctagon className="w-4 h-4" aria-hidden="true" />
            Trading Halted
          </div>
        )}
      </div>

      {/* Ops Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-500 mb-2">
            <span>Pending Gate Queue</span>
            <ShieldCheck className="w-4 h-4 text-amber-500" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
            {metrics.pendingCount}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-500 mb-2">
            <span>Settled Volume</span>
            <DollarSign className="w-4 h-4 text-emerald-500" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
            {formatCurrency(metrics.approvedVolume)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-500 mb-2">
            <span>Registered Accounts</span>
            <Users className="w-4 h-4 text-sky-500" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
            {metrics.userCount}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-500 mb-2">
            <span>Auto-Approve Limit</span>
            <SlidersHorizontal className="w-4 h-4 text-purple-500" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold font-mono-num text-slate-900 dark:text-white">
            {formatCurrency(metrics.threshold)}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Compliance console sections"
        className="flex gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl w-fit border border-slate-200 dark:border-slate-800"
      >
        {ADMIN_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              tab === t.key
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.label}
            {t.key === 'transactions' && metrics.pendingCount > 0 && (
              <span className="ml-2 px-1.5 py-0.5 text-[11px] rounded-full bg-amber-500/15 text-amber-500 font-mono-num">
                {metrics.pendingCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {success && (
        <div
          role="status"
          className="flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-sm rounded-xl p-4"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-sm rounded-xl p-4"
        >
          <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center">
          <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
        </div>
      ) : tab === 'transactions' ? (
        <section className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <h2 id="admin-tx-heading" className="text-base font-semibold text-slate-900 dark:text-white">
              Order Supervision Blotter
            </h2>
            <div className="flex gap-2">
              {['all', 'pending'].map((filterKey) => (
                <button
                  key={filterKey}
                  type="button"
                  onClick={() => setTxFilter(filterKey)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    txFilter === filterKey
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {filterKey === 'pending' ? `Pending Only (${metrics.pendingCount})` : 'All Orders'}
                </button>
              ))}
            </div>
          </div>

          {visibleTransactions.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">No matching transactions.</div>
          ) : (
            <div tabIndex={0} role="region" aria-labelledby="admin-tx-heading" className="table-scroll-region">
              <table className="w-full text-sm border-separate border-spacing-0">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60">
                    <th scope="col" className="px-5 py-3 font-medium">Trader</th>
                    <th scope="col" className="px-4 py-3 font-medium">Order</th>
                    <th scope="col" className="px-4 py-3 font-medium text-right">Qty × Price</th>
                    <th scope="col" className="px-4 py-3 font-medium text-right">Notional</th>
                    <th scope="col" className="px-4 py-3 font-medium">Status &amp; Risk Note</th>
                    <th scope="col" className="px-4 py-3 font-medium">Date</th>
                    <th scope="col" className="px-5 py-3 font-medium text-right">Decision</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleTransactions.map((tx) => (
                    <tr
                      key={tx._id}
                      className="border-t border-slate-100 dark:border-slate-800/80 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <th scope="row" className="px-5 py-3.5 text-left font-normal">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {tx.userId?.firstName
                            ? `${tx.userId.firstName} ${tx.userId.lastName || ''}`
                            : 'User'}
                        </div>
                        <div className="text-xs text-slate-500">{tx.userId?.email || String(tx.userId)}</div>
                      </th>
                      <td className="px-4 py-3.5">
                        <span
                          className={`font-bold text-xs px-2 py-0.5 rounded-md ${
                            tx.type === 'buy'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'bg-red-500/10 text-red-600 dark:text-red-400'
                          }`}
                        >
                          {tx.type?.toUpperCase()}
                        </span>
                        <span className="ml-2 font-semibold text-slate-900 dark:text-white">
                          {tx.symbol}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num text-slate-600 dark:text-slate-300">
                        {tx.quantity} × {formatCurrency(tx.price)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(tx.totalAmount)}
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
                      <td className="px-4 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(tx.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {tx.status === 'pending' && tx.pendingKind === 'limit' ? (
                          <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[11px] font-medium">
                            Awaiting Limit Trigger
                          </span>
                        ) : tx.status === 'pending' ? (
                          <div className="inline-flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setReviewModal({ open: true, tx, targetStatus: 'approved' })
                              }
                              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setReviewModal({ open: true, tx, targetStatus: 'rejected' })
                              }
                              className="bg-red-600 hover:bg-red-500 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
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
      ) : tab === 'policy' ? (
        <section className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 max-w-2xl">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-1">
            Pre-Trade Risk Gate Policy
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
            Changes apply immediately to all incoming market and limit orders.
          </p>

          <form onSubmit={handlePolicySave} className="space-y-5">
            <div>
              <label
                htmlFor="policy-auto-max"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Auto-Approval Max Notional ($)
              </label>
              <p className="text-xs text-slate-500 mb-1.5">
                Orders above this value enter the Compliance Queue with escrow hold.
              </p>
              <input
                id="policy-auto-max"
                type="number"
                min="0"
                step="100"
                required
                value={policyForm.autoApproveMaxNotional}
                onChange={(e) =>
                  setPolicyForm((p) => ({ ...p, autoApproveMaxNotional: e.target.value }))
                }
                className="w-full font-mono-num bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="policy-hard-max"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Hard Max Single Order ($)
                </label>
                <input
                  id="policy-hard-max"
                  type="number"
                  min="100"
                  step="500"
                  required
                  value={policyForm.maxSingleOrderNotional}
                  onChange={(e) =>
                    setPolicyForm((p) => ({ ...p, maxSingleOrderNotional: e.target.value }))
                  }
                  className="w-full font-mono-num bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="policy-max-qty"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Max Order Quantity (Shares)
                </label>
                <input
                  id="policy-max-qty"
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={policyForm.maxOrderQuantity}
                  onChange={(e) =>
                    setPolicyForm((p) => ({ ...p, maxOrderQuantity: e.target.value }))
                  }
                  className="w-full font-mono-num bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policyForm.gateAllOrders}
                  onChange={(e) =>
                    setPolicyForm((p) => ({ ...p, gateAllOrders: e.target.checked }))
                  }
                  className="mt-1 h-4 w-4 rounded"
                />
                <div>
                  <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                    Strict Compliance Gate (Gate All Orders)
                  </span>
                  <span className="block text-xs text-slate-500">
                    Require manual administrator approval for every new order regardless of size.
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-red-500/20 bg-red-500/5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={policyForm.tradingHalted}
                  onChange={(e) =>
                    setPolicyForm((p) => ({ ...p, tradingHalted: e.target.checked }))
                  }
                  className="mt-1 h-4 w-4 rounded"
                />
                <div>
                  <span className="block text-sm font-semibold text-red-600 dark:text-red-400">
                    Emergency Circuit Breaker (Halt All Trading)
                  </span>
                  <span className="block text-xs text-slate-500">
                    Reject all incoming buy/sell submissions immediately until lifted.
                  </span>
                </div>
              </label>
            </div>

            <button
              type="submit"
              disabled={savingPolicy}
              className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold px-6 py-2.5 rounded-xl text-sm transition-colors cursor-pointer"
            >
              {savingPolicy ? 'Saving Policy...' : 'Save Risk Policy'}
            </button>
          </form>
        </section>
      ) : (
        <section className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 id="admin-users-heading" className="text-base font-semibold text-slate-900 dark:text-white">
              Registered Traders &amp; Capital Balances
            </h2>
          </div>

          <div tabIndex={0} role="region" aria-labelledby="admin-users-heading" className="table-scroll-region">
            <table className="w-full text-sm border-separate border-spacing-0">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60">
                  <th scope="col" className="px-5 py-3 font-medium">Name</th>
                  <th scope="col" className="px-4 py-3 font-medium">Role &amp; Status</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Cash</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Escrow</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Orders</th>
                  <th scope="col" className="px-5 py-3 font-medium text-right">Admin Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = String(u.id || u._id) === String(currentAdmin?.id || currentAdmin?._id);
                  return (
                    <tr
                      key={u._id}
                      className="border-t border-slate-100 dark:border-slate-800/80 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <th scope="row" className="px-5 py-3.5 text-left font-normal">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {u.firstName} {u.lastName}
                        </div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                      </th>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border uppercase ${
                              u.role === 'admin'
                                ? 'bg-purple-500/10 text-purple-500 border-purple-500/20'
                                : 'bg-sky-500/10 text-sky-500 border-sky-500/20'
                            }`}
                          >
                            {u.role}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border uppercase ${
                              u.status === 'suspended'
                                ? 'bg-red-500/10 text-red-500 border-red-500/20'
                                : 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                            }`}
                          >
                            {u.status || 'active'}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num text-slate-900 dark:text-white">
                        {formatCurrency(u.cashBalance)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num text-amber-500">
                        {formatCurrency(u.reservedCash)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num text-slate-600 dark:text-slate-300">
                        {u.totalOrders || 0}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleUserAction(
                                u._id,
                                { grantCash: 10000 },
                                `Granted $10,000 paper capital to ${u.email}.`
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-emerald-600/10 hover:bg-emerald-600 hover:text-white text-emerald-600 dark:text-emerald-400 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            +$10k Funds
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() =>
                                handleUserAction(
                                  u._id,
                                  { status: u.status === 'suspended' ? 'active' : 'suspended' },
                                  `${u.email} ${u.status === 'suspended' ? 'reactivated' : 'suspended'}.`
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-red-600 hover:text-white text-slate-600 dark:text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
                            >
                              {u.status === 'suspended' ? 'Activate' : 'Suspend'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <ConfirmDialog
        open={reviewModal.open}
        title={
          reviewModal.targetStatus === 'approved'
            ? `Approve ${reviewModal.tx?.symbol} ${reviewModal.tx?.type?.toUpperCase()} order?`
            : `Reject ${reviewModal.tx?.symbol} ${reviewModal.tx?.type?.toUpperCase()} order?`
        }
        description={
          reviewModal.targetStatus === 'approved'
            ? `Settling ${reviewModal.tx?.quantity} shares of ${reviewModal.tx?.symbol} (${formatCurrency(reviewModal.tx?.totalAmount)}) for ${reviewModal.tx?.userId?.email || 'trader'}.`
            : `Rejecting this order will immediately refund reserved escrow back to ${reviewModal.tx?.userId?.email || 'the trader'}.`
        }
        confirmLabel={reviewModal.targetStatus === 'approved' ? 'Approve & Settle' : 'Reject & Refund'}
        destructive={reviewModal.targetStatus === 'rejected'}
        noteLabel="Compliance Audit Note (optional)"
        notePlaceholder="e.g. Approved after position concentration check"
        onCancel={() => setReviewModal({ open: false, tx: null, targetStatus: 'approved' })}
        onConfirm={handleReviewConfirm}
      />
    </main>
  );
}
