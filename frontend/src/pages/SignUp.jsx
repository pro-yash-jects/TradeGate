import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import { getApiErrorMessage } from '../api/axios';
import { useAuth } from '../context/AuthContext';

export default function SignUp() {
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { signup } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await signup(form.firstName, form.lastName, form.email, form.password);
      navigate(res?.token ? '/dashboard' : '/login');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Signup failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'tg-input w-full bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 transition-colors';

  return (
    <main className="min-h-[calc(100dvh-4rem)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 shadow-sm">
          <div className="text-center mb-7">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Create your account
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
              Start with $100,000 in virtual trading capital
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-sm rounded-xl p-3.5 mb-6"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <div className="tg-field">
                <label
                  htmlFor="signup-firstName"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  First Name
                </label>
                <input
                  id="signup-firstName"
                  name="firstName"
                  type="text"
                  required
                  autoComplete="given-name"
                  enterKeyHint="next"
                  value={form.firstName}
                  onChange={handleChange}
                  className={inputClass}
                  placeholder="Jordan"
                />
              </div>

              <div className="tg-field">
                <label
                  htmlFor="signup-lastName"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Last Name
                </label>
                <input
                  id="signup-lastName"
                  name="lastName"
                  type="text"
                  required
                  autoComplete="family-name"
                  enterKeyHint="next"
                  value={form.lastName}
                  onChange={handleChange}
                  className={inputClass}
                  placeholder="Patel"
                />
              </div>
            </div>

            <div className="tg-field">
              <label
                htmlFor="signup-email"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Email Address
              </label>
              <span id="signup-email-hint" className="block text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                Format: you@example.com
              </span>
              <input
                id="signup-email"
                name="email"
                type="email"
                required
                autoComplete="username"
                spellCheck="false"
                enterKeyHint="next"
                aria-describedby="signup-email-hint"
                value={form.email}
                onChange={handleChange}
                className={inputClass}
                placeholder="you@example.com"
              />
              <p className="tg-error-msg items-center gap-1.5 text-xs text-red-500 mt-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Enter an email address in the format you@example.com.
              </p>
            </div>

            <div className="tg-field">
              <label
                htmlFor="signup-password"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Password
              </label>
              <p id="signup-password-rules" className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                Use at least 8 characters with letters and numbers.
              </p>
              <div className="relative">
                <input
                  id="signup-password"
                  name="new-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  enterKeyHint="done"
                  aria-describedby="signup-password-rules"
                  value={form.password}
                  onChange={handleChange}
                  className={`${inputClass} pr-11`}
                  placeholder="At least 8 characters"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <p className="tg-error-msg items-center gap-1.5 text-xs text-red-500 mt-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Password must be at least 8 characters long.
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-emerald-600/50 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-xl transition-colors cursor-pointer"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Creating account...
                </span>
              ) : (
                'Create Account'
              )}
            </button>
          </form>

          <p className="text-center text-slate-500 dark:text-slate-400 text-sm mt-6">
            Already have an account?{' '}
            <Link
              to="/login"
              className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
