import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Moon, Sun, User } from 'lucide-react';
import { api } from '../api';

interface LoginPageProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onSuccess: (username: string | null) => void;
}

export function LoginPage({ theme, onToggleTheme, onSuccess }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Enter both username and password.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.login(username.trim(), password, remember);
      if (res.authenticated) {
        onSuccess(res.username);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="relative flex min-h-screen w-screen flex-col items-center justify-center p-6"
      style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}
    >
      <button
        type="button"
        title="Toggle theme"
        onClick={onToggleTheme}
        className="absolute right-5 top-5 rounded-lg border p-2 transition-colors hover:bg-[var(--bg-hover)]"
        style={{
          borderColor: 'var(--border)',
          color: 'var(--text-secondary)',
        }}
      >
        {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
      </button>

      <div
        className="w-full max-w-sm rounded-2xl border p-8"
        style={{
          background: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        <div className="mb-7 flex flex-col items-center text-center">
          <div
            className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl border"
            style={{
              background: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
            }}
          >
            <img src="/favicon.svg" alt="Rhyolite" className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Sign in to Rhyolite</h1>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            Access your self-hosted Markdown vault
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label
              htmlFor="rhyolite-username"
              className="mb-1.5 block text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              Username
            </label>
            <div
              className="flex items-center gap-2 rounded-lg border px-3 py-2 focus-within:border-[var(--accent)]"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border)',
              }}
            >
              <User size={15} style={{ color: 'var(--text-muted)' }} />
              <input
                id="rhyolite-username"
                name="username"
                type="text"
                autoComplete="username"
                autoFocus
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="w-full bg-transparent text-sm outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="rhyolite-password"
              className="mb-1.5 block text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              Password
            </label>
            <div
              className="flex items-center gap-2 rounded-lg border px-3 py-2 focus-within:border-[var(--accent)]"
              style={{
                background: 'var(--bg-base)',
                borderColor: 'var(--border)',
              }}
            >
              <Lock size={15} style={{ color: 'var(--text-muted)' }} />
              <input
                id="rhyolite-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full bg-transparent text-sm outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="rounded p-0.5 transition-colors hover:text-[var(--text-primary)]"
                style={{ color: 'var(--text-muted)' }}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs select-none">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
            />
            <span style={{ color: 'var(--text-secondary)' }}>Keep me signed in</span>
          </label>

          {error && (
            <div
              className="rounded-lg border px-3 py-2 text-xs"
              style={{
                background: 'rgba(239, 100, 100, 0.1)',
                borderColor: 'rgba(239, 100, 100, 0.3)',
                color: 'var(--danger)',
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
            style={{ background: 'var(--accent)' }}
          >
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
