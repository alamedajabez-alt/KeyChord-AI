import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useAuth } from '../context/AuthContext';

type Mode = 'login' | 'register';

const inputClass =
  'w-full rounded-lg border border-[#252F28] bg-[#101511] px-3.5 py-2.5 text-sm text-[#F4F7F2] placeholder-[#8A9690]/60 focus:border-[#B7F34A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A]/40';

function destinationAfterAuth(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  // Only same-app paths; never an absolute URL (no open redirects).
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/dashboard';
}

export function AuthPage({ mode }: { mode: Mode }) {
  const { user, status, sessionExpired, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRegister = mode === 'register';
  const destination = destinationAfterAuth(location.state);

  if (status === 'authenticated' && user) {
    return <Navigate to={destination} replace />;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError(null);

    if (isRegister && password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await register({ name: name.trim(), email: email.trim(), password });
      } else {
        await login({ email: email.trim(), password });
      }
      navigate(destination, { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      setError(
        message && !/failed to fetch|networkerror|load failed/i.test(message)
          ? message
          : 'Could not reach the KeyChord AI server. Check your connection and try again.'
      );
      setPassword('');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0A0D0B] text-[#F4F7F2] flex flex-col">
      <header className="border-b border-[#252F28] bg-[#0A0D0B]">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between px-6 py-4">
          <Link to="/" className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A]">
            <BrandMark />
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-2">
            <h1 className="font-[var(--font-display)] text-3xl font-extrabold tracking-tight">
              {isRegister ? 'Create your account' : 'Sign in to KeyChord AI'}
            </h1>
            <p className="text-sm text-[#8A9690]">
              {isRegister
                ? 'Your songs and analyses are private to your account.'
                : 'Open your private library of songs and chord analyses.'}
            </p>
          </div>

          {sessionExpired && !error && (
            <div role="status" className="flex items-start gap-2.5 rounded-lg border border-[#252F28] bg-[#151C17] px-3.5 py-3 text-sm text-[#F4F7F2]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <span>Your session ended. Please sign in again to continue.</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-[#252F28] bg-[#101511] p-5 sm:p-6" noValidate>
            {isRegister && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-xs font-medium text-[#8A9690]">
                  Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#8A9690]">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-[#8A9690]">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                required
                minLength={isRegister ? 8 : undefined}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
                aria-describedby={isRegister ? 'auth-password-hint' : undefined}
              />
              {isRegister && (
                <p id="auth-password-hint" className="text-[11px] text-[#8A9690]">
                  At least 8 characters.
                </p>
              )}
            </div>

            {error && (
              <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-sm text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !email || !password || (isRegister && !name.trim())}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#B7F34A] px-4 py-2.5 text-sm font-bold text-[#0A0D0B] transition-colors hover:bg-[#c8f76e] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#101511]"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isRegister ? 'Create account' : 'Sign in'}
            </button>
          </form>

          <p className="text-center text-sm text-[#8A9690]">
            {isRegister ? 'Already have an account?' : 'New to KeyChord AI?'}{' '}
            <Link
              to={isRegister ? '/login' : '/register'}
              state={location.state}
              className="font-semibold text-[#B7F34A] hover:text-[#c8f76e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A] rounded"
            >
              {isRegister ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
