import { useState } from 'react';
import { ArrowLeft, Check, Clock, Crown, KeyRound, LogOut, Play, ShieldCheck, User } from 'lucide-react';
import type { SafeUser, TitleItem } from '../types/cinema';
import { formatTimecode } from '../utils/formatters';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AuthViewProps {
  user: SafeUser | null;
  titles?: TitleItem[];
  googleAuthEnabled: boolean;
  onLogin: (email: string, password: string) => Promise<SafeUser>;
  onGoogleLogin: () => Promise<SafeUser>;
  onRegister: (name: string, email: string, password: string) => Promise<SafeUser>;
  onLogout: () => Promise<void>;
  onRequestPasswordReset: (email: string) => Promise<{ ok: boolean; message: string }>;
  onConfirmPasswordReset: (
    email: string,
    code: string,
    newPassword: string,
  ) => Promise<{ ok: boolean; message: string }>;
  onUpdateProfileName: (name: string) => Promise<SafeUser>;
  onSelectTitle?: (item: TitleItem, autoPlay?: boolean) => void;
  onOpenVip: () => void;
  onOpenAdmin: () => void;
  onBack: () => void;
}

type AuthMode = 'login' | 'register' | 'reset';

export function AuthView({
  user,
  titles = [],
  googleAuthEnabled,
  onLogin,
  onGoogleLogin,
  onRegister,
  onLogout,
  onRequestPasswordReset,
  onConfirmPasswordReset,
  onUpdateProfileName,
  onSelectTitle,
  onOpenVip,
  onOpenAdmin,
  onBack,
}: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetRequested, setResetRequested] = useState(false);

  const [profileName, setProfileName] = useState(user?.name ?? '');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const handleGoogleClick = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setGoogleBusy(true);
    try {
      await onGoogleLogin();
      setStatusMsg('Signed in with Google.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setErrorMsg(
        msg.includes('popup-closed-by-user')
          ? 'Google sign-in window was closed before completing.'
          : msg,
      );
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await onLogin(email, password);
        setStatusMsg('Signed in successfully.');
      } else if (mode === 'register') {
        await onRegister(name, email, password);
        setStatusMsg('Account created and signed in.');
      } else if (mode === 'reset') {
        if (!resetRequested) {
          const res = await onRequestPasswordReset(email);
          setResetRequested(true);
          setStatusMsg(res.message);
        } else {
          const res = await onConfirmPasswordReset(email, resetCode, password);
          setStatusMsg(res.message);
          setResetRequested(false);
          setMode('login');
          setPassword('');
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await onUpdateProfileName(profileName);
      setStatusMsg('Profile updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setBusy(false);
    }
  };

  if (user) {
    return (
      <div className="min-h-screen bg-[#09090B] pb-16">
        <div className="mx-auto max-w-3xl px-4 pt-8 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/10 bg-[#141418] px-3.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Home</span>
          </button>

          <div className="mt-6 rounded-2xl border border-white/10 bg-[#121216] p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-6">
              <div className="flex items-center gap-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-red-600/15 text-red-400">
                  <User className="h-6 w-6" aria-hidden="true" />
                </div>
                <div>
                  <h1 className="font-display text-2xl font-extrabold text-white">
                    {user.name}
                  </h1>
                  <p className="text-sm text-zinc-400">{user.email}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void onLogout()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 text-xs font-semibold text-zinc-200 hover:bg-white/10"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>

            {/* VIP & Watch Summary */}
            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-white/10 bg-[#09090B] p-4">
                <p className="text-xs text-zinc-400">Membership Status</p>
                <p className="font-display mt-1 text-base font-bold text-white">
                  {user.vipStatus === 'active'
                    ? 'VIP Active'
                    : user.vipStatus === 'pending'
                      ? 'VIP Pending Approval'
                      : 'Free Public Access'}
                </p>
                {user.vipStatus !== 'active' && (
                  <button
                    type="button"
                    onClick={onOpenVip}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-red-400 hover:underline"
                  >
                    <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Upgrade to VIP</span>
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-white/10 bg-[#09090B] p-4">
                <p className="text-xs text-zinc-400">My List</p>
                <p className="font-display mt-1 text-base font-bold text-white tabular-nums">
                  {user.myList.length} Saved Titles
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#09090B] p-4">
                <p className="text-xs text-zinc-400">Watch History</p>
                <p className="font-display mt-1 text-base font-bold text-white tabular-nums">
                  {user.watchHistory.length} Watched
                </p>
              </div>
            </div>

            {/* Admin-Only Shortcut (never rendered to non-admin users) */}
            {user.role === 'admin' && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-500/30 bg-red-600/10 p-4">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="h-5 w-5 text-red-400" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-bold text-white">Administrator Access Verified</p>
                    <p className="text-xs text-zinc-300">
                      Manage movies, series, Bunny Stream URLs, VIP requests, users, and AdSense settings.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="min-h-[40px] rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-500"
                >
                  Open Admin Dashboard
                </button>
              </div>
            )}

            {/* Recently Watched History */}
            {user.watchHistory.length > 0 && (
              <div className="mt-6 border-t border-white/10 pt-6">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-red-400" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-white">Recently Watched</h2>
                </div>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {user.watchHistory.slice(0, 6).map((entry) => {
                    const matched = titles.find((t) => t.id === entry.titleId);
                    if (!matched) return null;
                    return (
                      <button
                        key={entry.titleId}
                        type="button"
                        onClick={() => onSelectTitle?.(matched, true)}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#09090B] p-3 text-left transition-colors hover:border-red-500/40"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-white">{matched.title}</p>
                          <p className="text-xs text-zinc-400 tabular-nums">
                            {entry.episodeNumber
                              ? `S${entry.seasonNumber ?? 1} E${entry.episodeNumber} · `
                              : ''}
                            {formatTimecode(entry.currentTimeSeconds)} / {formatTimecode(entry.durationSeconds)}
                          </p>
                        </div>
                        <Play className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Edit Profile Name */}
            <form onSubmit={handleProfileSave} className="mt-6 space-y-4 border-t border-white/10 pt-6">
              <h2 className="font-display text-base font-bold text-white">Profile Settings</h2>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="Display Name"
                  aria-label="Display Name"
                  className="h-10 flex-1 rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[40px] rounded-lg bg-white px-5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-50"
                >
                  Save Profile
                </button>
              </div>
              {statusMsg && (
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{statusMsg}</span>
                </p>
              )}
              {errorMsg && <p className="text-xs font-medium text-red-400">{errorMsg}</p>}
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090B] pb-16">
      <div className="mx-auto max-w-md px-4 pt-10 sm:px-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/10 bg-[#141418] px-3.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Home</span>
        </button>

        <div className="mt-6 rounded-2xl border border-white/10 bg-[#121216] p-6 sm:p-8">
          <h1 className="font-display text-2xl font-extrabold text-white">
            {mode === 'login'
              ? 'Sign In to KEGAFILMS'
              : mode === 'register'
                ? 'Create Account'
                : 'Reset Password'}
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            {mode === 'login'
              ? 'Access your My List, watch history, and VIP membership.'
              : mode === 'register'
                ? 'Join KEGAFILMS.NET to save favorites and request VIP access.'
                : 'Request a 6-digit password reset code for your account email.'}
          </p>

          <div className="mt-5 grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-[#09090B] p-1">
            {(
              [
                { id: 'login', label: 'Sign In' },
                { id: 'register', label: 'Register' },
                { id: 'reset', label: 'Reset' },
              ] as { id: AuthMode; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setErrorMsg(null);
                  setStatusMsg(null);
                }}
                className={`min-h-[34px] rounded-md text-xs font-semibold transition-colors ${
                  mode === tab.id ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {googleAuthEnabled && mode !== 'reset' && (
            <div className="mt-5 space-y-4">
              <GoogleSignInButton
                label={mode === 'register' ? 'Continue with Google' : 'Sign in with Google'}
                busy={googleBusy}
                disabled={busy}
                onClick={() => void handleGoogleClick()}
              />
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-white/10" />
                <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  or with email
                </span>
                <div className="h-px flex-1 bg-white/10" />
              </div>
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <label className="block">
                <span className="text-xs font-medium text-zinc-400">Full Name</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
                />
              </label>
            )}

            <label className="block">
              <span className="text-xs font-medium text-zinc-400">Email Address</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
              />
            </label>

            {mode === 'reset' && resetRequested && (
              <label className="block">
                <span className="text-xs font-medium text-zinc-400">6-Digit Verification Code</span>
                <input
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="123456"
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 font-mono text-sm text-white focus:border-red-600 focus:outline-none"
                />
              </label>
            )}

            {(mode !== 'reset' || resetRequested) && (
              <label className="block">
                <span className="text-xs font-medium text-zinc-400">
                  {mode === 'reset' ? 'New Password (min 8 characters)' : 'Password'}
                </span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 h-10 w-full rounded-lg border border-white/15 bg-[#09090B] px-3 text-sm text-white focus:border-red-600 focus:outline-none"
                />
              </label>
            )}

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-red-400">
                {errorMsg}
              </p>
            )}
            {statusMsg && (
              <p className="text-xs font-medium text-emerald-400">{statusMsg}</p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-red-600 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>
                {busy
                  ? 'Processing...'
                  : mode === 'login'
                    ? 'Sign In'
                    : mode === 'register'
                      ? 'Create Account'
                      : resetRequested
                        ? 'Confirm New Password'
                        : 'Send Reset Code'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
