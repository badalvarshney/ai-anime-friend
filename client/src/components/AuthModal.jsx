import { useState } from 'react';
import { X, Cloud, LogIn, UserPlus, LogOut, CheckCircle2, AlertCircle } from 'lucide-react';
import { api, setStoredAuthToken } from '../services/api.js';

export default function AuthModal({ isOpen, onClose, user, onAuthSuccess, onLogout }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg('');
    setBusy(true);
    try {
      const res =
        mode === 'register'
          ? await api.register({ email, password, displayName })
          : await api.login({ email, password });
      setStoredAuthToken(res.token);
      setPassword('');
      await onAuthSuccess(res.user);
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cloud Account Sync"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
    >
      <div className="w-full max-w-md rounded-3xl bg-zinc-950 border border-white/12 shadow-2xl overflow-hidden text-zinc-100">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-violet-400" />
            <h2 className="text-base font-bold text-white">Cloud Account &amp; Sync</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="p-1.5 rounded-xl hover:bg-white/10 text-zinc-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {user ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{user.displayName}</p>
                  <p className="text-xs text-zinc-300 truncate">{user.email}</p>
                  <p className="text-[11px] text-emerald-300 mt-1">
                    Synced across Web &amp; Desktop (conversations, memory &amp; companion)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  await onLogout();
                  onClose();
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-200 text-xs font-semibold transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-black border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg('');
                  }}
                  className={`py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    mode === 'login'
                      ? 'bg-violet-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setErrorMsg('');
                  }}
                  className={`py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    mode === 'register'
                      ? 'bg-violet-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                {mode === 'register' && (
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Your Name</label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Badal"
                      className="w-full rounded-xl px-3.5 py-2.5 text-sm bg-black border border-white/15 text-zinc-100 outline-none focus:border-violet-400"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm bg-black border border-white/15 text-zinc-100 outline-none focus:border-violet-400"
                  />
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm bg-black border border-white/15 text-zinc-100 outline-none focus:border-violet-400"
                  />
                </div>

                {errorMsg && (
                  <div className="flex items-center gap-2 text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 px-3 py-2 rounded-xl">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer"
                >
                  {mode === 'register' ? (
                    <>
                      <UserPlus className="w-4 h-4" />
                      <span>{busy ? 'Creating Account…' : 'Create Cloud Account'}</span>
                    </>
                  ) : (
                    <>
                      <LogIn className="w-4 h-4" />
                      <span>{busy ? 'Signing In…' : 'Sign In & Sync'}</span>
                    </>
                  )}
                </button>
              </form>

              <p className="text-[11px] text-zinc-500 text-center leading-relaxed">
                Log in with the same account on Web and Desktop Software to sync your chat
                history and cloud memory.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
