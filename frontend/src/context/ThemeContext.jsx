import { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext(null);

function getSystemPrefersDark() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function readStoredOverride() {
  try {
    const val = localStorage.getItem('color-scheme');
    if (val === 'light' || val === 'dark') return val;
    const legacy = localStorage.getItem('theme');
    if (legacy === 'light' || legacy === 'dark') {
      localStorage.setItem('color-scheme', legacy);
      localStorage.removeItem('theme');
      return legacy;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function ThemeProvider({ children }) {
  const [override, setOverride] = useState(() => readStoredOverride());
  const [systemDark, setSystemDark] = useState(() => getSystemPrefersDark());

  const dark = override ? override === 'dark' : systemDark;

  useEffect(() => {
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = (e) => setSystemDark(e.matches);
    mql.addEventListener('change', onSystemChange);

    const onStorage = (e) => {
      if (e.key === 'color-scheme') {
        setOverride(e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : null);
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      mql.removeEventListener('change', onSystemChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.content = override || 'light dark';
    }
    root.classList.toggle('dark', dark);
  }, [dark, override]);

  const toggleTheme = () => {
    const target = dark ? 'light' : 'dark';
    const currentSystem = getSystemPrefersDark() ? 'dark' : 'light';
    try {
      if (target === currentSystem) {
        localStorage.removeItem('color-scheme');
        setOverride(null);
      } else {
        localStorage.setItem('color-scheme', target);
        setOverride(target);
      }
    } catch {
      setOverride(target);
    }
  };

  return (
    <ThemeContext.Provider value={{ dark, override, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
