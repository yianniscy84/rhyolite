import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, Lock, Moon, Sun, User } from 'lucide-react';
import { api } from '../api';
import type { AuthRole } from '../types';
import { AuthBrandPanel } from './AuthBrandPanel';

interface LoginPageProps {
  mode?: 'login' | 'register';
  allowRegistration?: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onSuccess: (username: string | null, role?: AuthRole | null, isNewRegistration?: boolean) => void;
}

export function LoginPage({
  mode = 'login',
  allowRegistration = false,
  theme,
  onToggleTheme,
  onSuccess,
}: LoginPageProps) {
  const { t } = useTranslation();
  const [activeMode, setActiveMode] = useState<'login' | 'register'>(mode);
  const isRegister = activeMode === 'register';
  const isFirstRun = mode === 'register';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError(t('auth.errMissing'));
      return;
    }
    if (isRegister) {
      if (password.length < 6) {
        setError(t('auth.errMinLength'));
        return;
      }
      if (password !== confirmPassword) {
        setError(t('auth.errMismatch'));
        return;
      }
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = isRegister
        ? await api.register(username.trim(), password, remember)
        : await api.login(username.trim(), password, remember);
      if (res.authenticated) {
        onSuccess(res.username, res.role ?? (isRegister ? 'admin' : null), isRegister);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isRegister
            ? t('auth.errCreateFailed')
            : t('auth.errSignInFailed'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="relative grid min-h-screen w-screen lg:grid-cols-2"
      style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}
    >
      <AuthBrandPanel />

      <div className="relative flex flex-col items-center justify-center p-6 sm:p-10">
        <button
          type="button"
          title={t('auth.toggleTheme')}
          onClick={onToggleTheme}
          className="absolute right-5 top-5 rounded-[10px] border p-2 transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
            color: 'var(--text-secondary)',
          }}
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        {/* Compact mobile brand header */}
        <div className="mb-8 flex items-center gap-2.5 lg:hidden">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-[10px] border"
            style={{
              background: 'var(--bg-sidebar)',
              borderColor: 'var(--border)',
            }}
          >
            <img src="/favicon.svg" alt="Rhyolite" className="h-5 w-5" />
          </div>
          <span className="text-lg font-bold tracking-tight">Rhyolite</span>
        </div>

        <div className="w-full max-w-sm">
          <div className="mb-7">
            <h1 className="text-2xl font-semibold tracking-tight">
              {isFirstRun
                ? t('auth.createAdminTitle')
                : isRegister
                  ? t('auth.createAccountTitle')
                  : t('auth.signInTitle')}
            </h1>
            <p className="mt-1.5 text-sm" style={{ color: 'var(--text-muted)' }}>
              {isFirstRun
                ? t('auth.createAdminSubtitle')
                : isRegister
                  ? t('auth.createAccountSubtitle')
                  : t('auth.signInSubtitle')}
            </p>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div>
              <label
                htmlFor="rhyolite-username"
                className="mb-1.5 block text-xs font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('auth.username')}
              </label>
              <div
                className="flex items-center gap-2.5 rounded-[10px] border px-3 py-2.5 transition-colors focus-within:border-[var(--accent)]"
                style={{
                  background: 'var(--bg-sidebar)',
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
                {t('auth.password')}
              </label>
              <div
                className="flex items-center gap-2.5 rounded-[10px] border px-3 py-2.5 transition-colors focus-within:border-[var(--accent)]"
                style={{
                  background: 'var(--bg-sidebar)',
                  borderColor: 'var(--border)',
                }}
              >
                <Lock size={15} style={{ color: 'var(--text-muted)' }} />
                <input
                  id="rhyolite-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isRegister ? t('auth.passwordMinPlaceholder') : t('auth.passwordPlaceholder')}
                  className="w-full bg-transparent text-sm outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                  className="rounded p-0.5 transition-colors hover:text-[var(--text-primary)]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {isRegister && (
              <div>
                <label
                  htmlFor="rhyolite-confirm-password"
                  className="mb-1.5 block text-xs font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {t('auth.confirmPassword')}
                </label>
                <div
                  className="flex items-center gap-2.5 rounded-[10px] border px-3 py-2.5 transition-colors focus-within:border-[var(--accent)]"
                  style={{
                    background: 'var(--bg-sidebar)',
                    borderColor: 'var(--border)',
                  }}
                >
                  <Lock size={15} style={{ color: 'var(--text-muted)' }} />
                  <input
                    id="rhyolite-confirm-password"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t('auth.confirmPasswordPlaceholder')}
                    className="w-full bg-transparent text-sm outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                </div>
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2 text-xs select-none">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
              />
              <span style={{ color: 'var(--text-secondary)' }}>{t('auth.keepSignedIn')}</span>
            </label>

            {error && (
              <div
                className="rounded-[10px] border px-3 py-2 text-xs"
                style={{
                  background: 'rgba(244, 63, 94, 0.1)',
                  borderColor: 'rgba(244, 63, 94, 0.3)',
                  color: 'var(--danger)',
                }}
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-[10px] py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
              style={{ background: 'var(--accent)' }}
            >
              {submitting
                ? isRegister
                  ? t('auth.creatingAccount')
                  : t('auth.signingIn')
                : isRegister
                  ? t('auth.createAccountTitle')
                  : t('auth.signInTitle')}
            </button>

            {!isFirstRun && allowRegistration && (
              <p className="pt-1 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                {isRegister ? `${t('auth.alreadyHaveAccount')} ` : `${t('auth.needAccount')} `}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setActiveMode(isRegister ? 'login' : 'register');
                  }}
                  className="font-medium hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  {isRegister ? t('auth.signInTitle') : t('auth.createAccountTitle')}
                </button>
              </p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
