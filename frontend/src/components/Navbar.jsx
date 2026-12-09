import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import {
  Activity,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Star,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { formatCurrency } from '../utils/format';

export default function Navbar() {
  const { user, logout, watchlist } = useAuth();
  const { dark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    navigate('/');
  };

  const isAdmin = user?.role?.toLowerCase() === 'admin';

  const navLinkClass = ({ isActive }) =>
    `relative px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
      isActive
        ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 underline decoration-2 underline-offset-8'
        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
    }`;

  return (
    <header className="bg-white/85 dark:bg-slate-950/85 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 sticky top-0 z-50 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-lg flex items-center justify-center shadow-sm shadow-emerald-500/20">
              <Activity className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Trade<span className="text-emerald-500">Gate</span>
            </span>
          </Link>

          {/* Primary Navigation */}
          <nav aria-label="Primary" className="hidden md:flex items-center gap-2">
            {user ? (
              <>
                <NavLink to="/dashboard" className={navLinkClass}>
                  Dashboard
                </NavLink>
                <NavLink to="/transactions" className={navLinkClass}>
                  Trade & Orders
                </NavLink>
                {isAdmin && (
                  <NavLink to="/admin" className={navLinkClass}>
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      Compliance
                    </span>
                  </NavLink>
                )}

                <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 mx-1" aria-hidden="true" />

                <Link
                  to="/transactions"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500/40 transition-colors"
                  title="Available Buying Power"
                >
                  <Wallet className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                  <span className="font-mono-num">{formatCurrency(user.cashBalance ?? 100000)}</span>
                </Link>

                {watchlist.length > 0 && (
                  <Link
                    to="/dashboard"
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    title="Saved watchlist symbols"
                  >
                    <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" aria-hidden="true" />
                    <span className="tabular-nums">{watchlist.length}</span>
                  </Link>
                )}

                <span className="text-slate-500 dark:text-slate-400 text-xs font-medium px-1.5">
                  {user.firstName}
                </span>
              </>
            ) : (
              <>
                <NavLink to="/login" className={navLinkClass}>
                  Sign In
                </NavLink>
                <Link
                  to="/signup"
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-4 py-2 rounded-xl text-sm transition-colors"
                >
                  Open Paper Account
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
              title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {dark ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            {user && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Logout
              </button>
            )}
          </nav>

          {/* Mobile controls */}
          <div className="flex md:hidden items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {dark ? <Sun className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
            </button>
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls="mobile-primary-menu"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              {menuOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {menuOpen && (
          <nav
            id="mobile-primary-menu"
            aria-label="Mobile Primary"
            className="md:hidden pb-4 pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1"
          >
            {user ? (
              <>
                <div className="flex items-center justify-between px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>Signed in as {user.firstName}</span>
                  <span className="font-mono-num font-semibold text-emerald-500">
                    {formatCurrency(user.cashBalance ?? 100000)}
                  </span>
                </div>
                <NavLink to="/dashboard" onClick={() => setMenuOpen(false)} className={(s) => `block ${navLinkClass(s)}`}>
                  Dashboard
                </NavLink>
                <NavLink to="/transactions" onClick={() => setMenuOpen(false)} className={(s) => `block ${navLinkClass(s)}`}>
                  Trade & Orders
                </NavLink>
                {isAdmin && (
                  <NavLink to="/admin" onClick={() => setMenuOpen(false)} className={(s) => `block ${navLinkClass(s)}`}>
                    Compliance Console
                  </NavLink>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full text-left px-3 py-2 text-sm font-medium text-red-500 hover:bg-red-500/10 rounded-lg cursor-pointer"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" onClick={() => setMenuOpen(false)} className={(s) => `block ${navLinkClass(s)}`}>
                  Sign In
                </NavLink>
                <NavLink to="/signup" onClick={() => setMenuOpen(false)} className={(s) => `block ${navLinkClass(s)}`}>
                  Open Paper Account
                </NavLink>
              </>
            )}
          </nav>
        )}
      </div>
    </header>
  );
}
