import { useEffect, useRef, useState } from 'react';
import {
  AppAccountUser,
  FIREBASE_PROJECT_ID,
  ParsedFirebaseAuthError,
  UserRecentRun,
  getFirebaseAuthorizedDomainsUrl,
  loginWithServer,
  parseFirebaseAuthError,
  registerWithServer,
  resetUserPassword,
  signInWithGooglePopup,
} from '../lib/firebase';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'signin' | 'signup';
  onClose: () => void;
  onLocalSignIn: (displayName: string) => void;
  onServerAuthSuccess: (
    user: AppAccountUser,
    favorites: string[],
    recentRuns: UserRecentRun[]
  ) => void;
}

export function AuthModal({
  open,
  initialMode = 'signin',
  onClose,
  onLocalSignIn,
  onServerAuthSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState<ParsedFirebaseAuthError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [domainCopied, setDomainCopied] = useState(false);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setAuthError(null);
    setNotice(null);
    setDomainCopied(false);
  }, [initialMode, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleGoogleAuth() {
    setAuthError(null);
    setNotice(null);
    setDomainCopied(false);
    setBusy(true);
    try {
      await signInWithGooglePopup();
      onClose();
    } catch (err) {
      setAuthError(parseFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyDomain(host: string) {
    try {
      await navigator.clipboard.writeText(host);
      setDomainCopied(true);
      window.setTimeout(() => setDomainCopied(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  }

  function handleLocalFallback() {
    onLocalSignIn(name.trim() || 'Pico Guest');
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setNotice(null);

    if (mode === 'signup' && name.trim().length < 2) {
      setAuthError({
        code: 'validation',
        message: 'Please enter your name (at least 2 characters).',
        isUnauthorizedDomain: false,
        host: '',
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setAuthError({
        code: 'validation',
        message: 'Please enter a valid email address.',
        isUnauthorizedDomain: false,
        host: '',
      });
      return;
    }
    if (
      mode === 'signup' &&
      (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password))
    ) {
      setAuthError({
        code: 'validation',
        message: 'Password must be at least 8 characters and include both letters and numbers.',
        isUnauthorizedDomain: false,
        host: '',
      });
      return;
    }
    if (mode === 'signin' && password.length < 1) {
      setAuthError({
        code: 'validation',
        message: 'Invalid email or password.',
        isUnauthorizedDomain: false,
        host: '',
      });
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const user = await registerWithServer(name, email, password);
        onServerAuthSuccess(user, [], []);
      } else {
        const data = await loginWithServer(email, password);
        onServerAuthSuccess(data.user, data.favorites, data.recentRuns);
      }
      setPassword('');
      onClose();
    } catch (err) {
      setAuthError({
        code: 'server-auth',
        message:
          err instanceof Error
            ? err.message
            : 'Authentication failed. Please check your details and try again.',
        isUnauthorizedDomain: false,
        host: '',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleForgotPassword() {
    setAuthError(null);
    setNotice(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setAuthError({
        code: 'validation',
        message: 'Enter your email address above first.',
        isUnauthorizedDomain: false,
        host: '',
      });
      return;
    }
    setBusy(true);
    try {
      await resetUserPassword(email);
    } catch {
      // Do not reveal whether an account exists for that email
    } finally {
      setBusy(false);
    }
    setNotice('If an account matches that email address, reset instructions have been dispatched.');
  }

  return (
    <div
      className="tw-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tw-auth-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="tw-auth-card">
        <div className="tw-auth-head">
          <div>
            <p className="tw-eyebrow">Firebase Account · {FIREBASE_PROJECT_ID}</p>
            <h2 id="tw-auth-title" className="tw-auth-title">
              {mode === 'signin' ? 'Sign in to Pico Tools' : 'Create your account'}
            </h2>
          </div>
          <button
            type="button"
            className="tw-modal-close"
            aria-label="Close sign in dialog"
            onClick={onClose}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M3 3l10 10M13 3L3 13" />
            </svg>
          </button>
        </div>

        <p className="tw-auth-sub">
          Sync your bookmarked tools and recent utilities across sessions using Google Authentication or email.
        </p>

        <button
          type="button"
          className="tw-google-btn"
          disabled={busy}
          onClick={handleGoogleAuth}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.5c-.24 1.26-.96 2.33-2.04 3.04l3.3 2.56c1.93-1.78 3.04-4.4 3.04-7.5 0-.72-.06-1.42-.18-2.1H12Z"
            />
            <path
              fill="#4285F4"
              d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.3-2.56c-.9.6-2.06.96-3.32.96-2.55 0-4.72-1.72-5.49-4.04H3.1v2.64A9.99 9.99 0 0 0 12 22Z"
            />
            <path
              fill="#FBBC05"
              d="M6.51 13.94A5.98 5.98 0 0 1 6.2 12c0-.67.12-1.33.31-1.94V7.42H3.1A9.99 9.99 0 0 0 2 12c0 1.61.39 3.14 1.1 4.58l3.41-2.64Z"
            />
            <path
              fill="#34A853"
              d="M12 6.02c1.47 0 2.79.5 3.83 1.5l2.87-2.87C16.95 3.02 14.7 2 12 2A9.99 9.99 0 0 0 3.1 7.42l3.41 2.64C7.28 7.74 9.45 6.02 12 6.02Z"
            />
          </svg>
          <span>{busy ? 'Connecting…' : 'Continue with Google'}</span>
        </button>

        {authError?.isUnauthorizedDomain && (
          <div className="tw-domain-help" role="alert">
            <p className="tw-domain-help-title">Preview domain needs one-time approval</p>
            <p className="tw-domain-help-copy">{authError.message}</p>
            <code className="tw-domain-chip">{authError.host}</code>
            <div className="tw-domain-actions">
              <button
                type="button"
                className="tw-domain-btn"
                onClick={() => handleCopyDomain(authError.host)}
              >
                {domainCopied ? 'Domain Copied' : 'Copy Domain'}
              </button>
              <a
                href={getFirebaseAuthorizedDomainsUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="tw-domain-btn"
              >
                Firebase Settings ↗
              </a>
              <button
                type="button"
                className="tw-domain-btn is-primary"
                onClick={handleLocalFallback}
              >
                Continue with Local Profile
              </button>
              <button
                type="button"
                className="tw-domain-btn"
                onClick={() => emailInputRef.current?.focus()}
              >
                Use Email Instead
              </button>
            </div>
          </div>
        )}

        <div className="tw-auth-divider">
          <span>or use email &amp; password</span>
        </div>

        <div className="tw-auth-tabs" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            className={`tw-auth-tab ${mode === 'signin' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('signin');
              setAuthError(null);
              setNotice(null);
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={`tw-auth-tab ${mode === 'signup' ? 'is-active' : ''}`}
            onClick={() => {
              setMode('signup');
              setAuthError(null);
              setNotice(null);
            }}
          >
            Sign Up
          </button>
        </div>

        <form className="tw-auth-form" onSubmit={handleSubmit} noValidate>
          {mode === 'signup' && (
            <label className="tw-field">
              <span>Full Name</span>
              <input
                type="text"
                className="tw-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Mercer"
                autoComplete="name"
                required
              />
            </label>
          )}

          <label className="tw-field">
            <span>Email Address</span>
            <input
              ref={emailInputRef}
              type="email"
              className="tw-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@company.com"
              autoComplete="email"
              required
            />
          </label>

          <label className="tw-field">
            <span>Password</span>
            <input
              type="password"
              className="tw-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="8+ chars (letters & numbers)"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              required
            />
          </label>

          {authError && !authError.isUnauthorizedDomain && (
            <p className="tw-form-alert is-error" role="alert">
              {authError.message}
            </p>
          )}

          {notice && (
            <p className="tw-form-alert is-success" role="status">
              {notice}
            </p>
          )}

          <div className="tw-auth-footer">
            {mode === 'signin' ? (
              <button
                type="button"
                className="tw-auth-reset"
                onClick={handleForgotPassword}
                disabled={busy}
              >
                Forgot password?
              </button>
            ) : (
              <span className="tw-auth-note">Encrypted server account · zero spam</span>
            )}

            <button type="submit" className="tw-submit-btn" disabled={busy}>
              <span>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign In' : 'Create Account'}</span>
              <span aria-hidden="true">↗</span>
            </button>
          </div>
        </form>

        <div className="tw-auth-local-row">
          <button type="button" className="tw-auth-reset" onClick={handleLocalFallback}>
            Continue with a Local Profile on this device instead
          </button>
        </div>
      </div>
    </div>
  );
}
