import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, Search, Star, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import api, { getApiErrorMessage } from '../api/axios';
import HoldingsTable from '../components/HoldingsTable';
import PortfolioSummary from '../components/PortfolioSummary';
import StockCard from '../components/StockCard';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatPercent } from '../utils/format';

const POPULAR_TICKERS = ['AAPL', 'NVDA', 'MSFT', 'GOOGL', 'AMZN', 'TSLA', 'META', 'SPY'];

export default function Dashboard() {
  const { user, watchlist, removeFromWatchlist, refreshUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialSym = (searchParams.get('symbol') || 'AAPL').toUpperCase();
  const [symbolInput, setSymbolInput] = useState(initialSym);
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [quote, setQuote] = useState(null);
  const [searchedSymbol, setSearchedSymbol] = useState('');
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');

  const [portfolio, setPortfolio] = useState(null);
  const [watchlistQuotes, setWatchlistQuotes] = useState({});
  const [refreshing, setRefreshing] = useState(false);

  const fetchQuote = useCallback(async (rawSym) => {
    const trimmed = String(rawSym || '').trim().toUpperCase();
    if (!trimmed) return;

    setSymbolInput(trimmed);
    setShowSuggestions(false);
    setQuoteError('');
    setQuoteLoading(true);

    try {
      const res = await api.get(`/stocks/search/${encodeURIComponent(trimmed)}`);
      setQuote(res.data);
      setSearchedSymbol(res.data.symbol || trimmed);
    } catch (err) {
      setQuote(null);
      setQuoteError(getApiErrorMessage(err, `Failed to load quote for ${trimmed}.`));
    } finally {
      setQuoteLoading(false);
    }
  }, []);

  const loadPortfolioAndWatchlist = useCallback(async () => {
    try {
      const portfolioPromise = api.get('/transactions/portfolio');
      const quotesPromise =
        watchlist.length > 0
          ? api.get(`/stocks/quotes?symbols=${encodeURIComponent(watchlist.join(','))}`)
          : Promise.resolve({ data: { quotes: {} } });

      const [portRes, quotesRes] = await Promise.all([portfolioPromise, quotesPromise]);
      setPortfolio(portRes.data);
      setWatchlistQuotes(quotesRes.data?.quotes || {});
    } catch {
      // ignore transient load failure
    }
  }, [watchlist]);

  useEffect(() => {
    fetchQuote(initialSym);
  }, [fetchQuote, initialSym]);

  useEffect(() => {
    loadPortfolioAndWatchlist();
  }, [loadPortfolioAndWatchlist]);

  // Debounced ticker search autocomplete
  useEffect(() => {
    const q = symbolInput.trim();
    if (!q || !showSuggestions) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await api.get(`/stocks/search?q=${encodeURIComponent(q)}`);
        setSuggestions(res.data?.results || []);
      } catch {
        setSuggestions([]);
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [symbolInput, showSuggestions]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const cleaned = symbolInput.trim().toUpperCase();
    if (!cleaned) return;
    setSearchParams({ symbol: cleaned });
    fetchQuote(cleaned);
  };

  const selectSymbol = (sym) => {
    const cleaned = sym.toUpperCase();
    setSearchParams({ symbol: cleaned });
    fetchQuote(cleaned);
  };

  const handleRefreshAll = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        fetchQuote(searchedSymbol || symbolInput || 'AAPL'),
        loadPortfolioAndWatchlist(),
        refreshUser(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Page header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Trading Dashboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Welcome back, {user?.firstName}. Monitor real-time quotes, positions, and watchlist exposure.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefreshAll}
          disabled={refreshing}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh Market Data
        </button>
      </div>

      {/* Portfolio KPI Cards */}
      <PortfolioSummary portfolio={portfolio} />

      {/* Search & Watchlist Row */}
      <div className="grid lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 space-y-4">
          {/* Search Form with Autocomplete */}
          <form onSubmit={handleSearchSubmit} className="relative">
            <div className="flex gap-3">
              <div className="relative flex-1">
                <Search
                  className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search stock symbol or company"
                  value={symbolInput}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
                  onChange={(e) => {
                    setSymbolInput(e.target.value);
                    setShowSuggestions(true);
                  }}
                  placeholder="Search ticker or company (e.g. AAPL, NVIDIA, SPY)"
                  className="w-full bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl pl-11 pr-4 py-3 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 transition-colors"
                />

                {showSuggestions && suggestions.length > 0 && (
                  <ul
                    role="listbox"
                    aria-label="Matching tickers"
                    className="absolute z-30 left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden max-h-64 overflow-y-auto"
                  >
                    {suggestions.map((item) => (
                      <li key={item.symbol}>
                        <button
                          type="button"
                          onMouseDown={() => selectSymbol(item.symbol)}
                          className="w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 flex-1 truncate">
                            <span className="font-semibold text-sm text-slate-900 dark:text-white">
                              {item.symbol}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 ml-2">
                              {item.name}
                            </span>
                          </div>
                          <span className="text-[11px] font-medium text-slate-400 shrink-0">
                            {item.exchange}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <button
                type="submit"
                disabled={quoteLoading}
                className="bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-600/50 text-white font-semibold px-6 py-3 rounded-xl text-sm transition-colors cursor-pointer shrink-0"
              >
                {quoteLoading ? 'Loading...' : 'Lookup'}
              </button>
            </div>
          </form>

          {/* Popular tickers */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-400 mr-1">Quick Tickers:</span>
            {POPULAR_TICKERS.map((t) => {
              const active = searchedSymbol === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => selectSymbol(t)}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-emerald-500/40'
                  }`}
                >
                  {t}
                </button>
              );
            })}
          </div>

          {quoteError && (
            <div
              role="alert"
              className="bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-sm rounded-xl p-4"
            >
              {quoteError}
            </div>
          )}

          {quoteLoading && !quote && (
            <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 flex justify-center">
              <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
            </div>
          )}

          {quote && <StockCard symbol={searchedSymbol} data={quote} />}
        </div>

        {/* Live Watchlist Panel */}
        <aside className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-400 fill-amber-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Watchlist
              </h2>
            </div>
            <span className="text-xs text-slate-400">{watchlist.length} symbols</span>
          </div>

          {watchlist.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Star any ticker in the quote card to monitor live prices here.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {watchlist.map((sym) => {
                const wQuote = watchlistQuotes[sym];
                const pos = (wQuote?.change ?? 0) >= 0;
                const isSelected = searchedSymbol === sym;
                return (
                  <li
                    key={sym}
                    className={`flex items-center justify-between gap-2 p-3 rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-emerald-500/50 bg-emerald-500/5'
                        : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 hover:border-emerald-500/30'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectSymbol(sym)}
                      className="flex-1 text-left cursor-pointer min-w-0"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white">
                          {sym}
                        </span>
                        <span className="font-mono-num text-sm font-semibold text-slate-900 dark:text-white">
                          {wQuote ? formatCurrency(wQuote.price) : '—'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between mt-0.5">
                        <span className="text-[11px] text-slate-500 truncate pr-2">
                          {wQuote?.name || 'Click to view chart'}
                        </span>
                        {wQuote && (
                          <span
                            className={`inline-flex items-center gap-0.5 text-[11px] font-mono-num font-medium ${
                              pos
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {pos ? (
                              <TrendingUp className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <TrendingDown className="w-3 h-3" aria-hidden="true" />
                            )}
                            {formatPercent(wQuote.changePercent)}
                          </span>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => removeFromWatchlist(sym)}
                      aria-label={`Remove ${sym} from watchlist`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>

      {/* Holdings & Capital Allocation */}
      <HoldingsTable
        holdings={portfolio?.holdings || []}
        allocation={portfolio?.allocation || []}
        onSelectSymbol={selectSymbol}
      />
    </main>
  );
}
