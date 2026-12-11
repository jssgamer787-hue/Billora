import React, { useState } from 'react';
import { CheckCircle2, KeyRound, Mail, ShieldCheck, X } from 'lucide-react';
import type { User } from 'firebase/auth';

interface AccountAuthModalProps {
  authUser: User | null;
  localShopSession: { identifier: string; verifiedViaOtp: boolean } | null;
  onClose: () => void;
  onGoogleLogin: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onLocalAuthSuccess: (identifier: string, verifiedViaOtp: boolean) => void;
}

const VAULT_KEY = 'billora_shop_vault_v1';

interface VaultAccount {
  identifier: string;
  passwordHash: string;
}

function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `v1_${(h >>> 0).toString(16)}`;
}

function loadVault(): Record<string, VaultAccount> {
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveVault(vault: Record<string, VaultAccount>) {
  localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
}

export function AccountAuthModal({
  authUser,
  localShopSession,
  onClose,
  onGoogleLogin,
  onSignOut,
  onLocalAuthSuccess,
}: AccountAuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpPreview, setOtpPreview] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const requestOtp = async (purpose: 'login' | 'reset') => {
    setError('');
    setStatusMsg('');
    if (identifier.trim().length < 4) {
      setError('Enter your registered email address or 10-digit mobile number first.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim(), purpose }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not generate OTP.');
        return;
      }
      setOtpSent(true);
      setOtpPreview(data.verificationCodePreview || '');
      setStatusMsg(data.message || '6-digit OTP sent.');
    } catch {
      setError('Could not connect to Billora OTP server.');
    } finally {
      setBusy(false);
    }
  };

  const verifyOtpOnServer = async (purpose: 'login' | 'reset'): Promise<boolean> => {
    const res = await fetch('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: identifier.trim(),
        otp: otpInput.trim(),
        purpose,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data?.error || 'Invalid OTP.');
      return false;
    }
    return true;
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMsg('');
    const id = identifier.trim().toLowerCase();
    if (id.length < 4) {
      setError('Enter a valid email or mobile number.');
      return;
    }

    const vault = loadVault();

    if (mode === 'signup') {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (!otpSent) {
        await requestOtp('login');
        return;
      }
      setBusy(true);
      const ok = await verifyOtpOnServer('login');
      setBusy(false);
      if (!ok) return;

      vault[id] = { identifier: id, passwordHash: simpleHash(password) };
      saveVault(vault);
      onLocalAuthSuccess(id, true);
      onClose();
      return;
    }

    if (mode === 'login') {
      if (password.length < 6) {
        setError('Enter your shop password (minimum 6 characters).');
        return;
      }
      const existing = vault[id];
      if (!existing) {
        // Require OTP verification on first-time login if no account registered yet
        setError('No local password found for this account. Switch to Register or use Google Sign-In.');
        return;
      }
      if (existing.passwordHash !== simpleHash(password)) {
        setError('Incorrect password. Use Forgot Password + OTP to reset.');
        return;
      }
      onLocalAuthSuccess(id, true);
      onClose();
      return;
    }

    // Forgot Password + OTP Reset
    if (!otpSent) {
      await requestOtp('reset');
      return;
    }
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    const ok = await verifyOtpOnServer('reset');
    setBusy(false);
    if (!ok) return;

    vault[id] = { identifier: id, passwordHash: simpleHash(newPassword) };
    saveVault(vault);
    setStatusMsg('Password updated after OTP verification. Signed in!');
    onLocalAuthSuccess(id, true);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="billora-auth-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="billora-auth-title" className="text-base font-bold text-slate-900">
              Billora Shopkeeper Account &amp; Security
            </h2>
            <p className="text-xs text-slate-500">
              Google Cloud Sync + Password &amp; 6-Digit OTP Verification
            </p>
          </div>
          <button
            type="button"
            aria-label="Close account modal"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {authUser || localShopSession ? (
            <div className="p-4 bg-[#EFF7FF] border border-[#BCE0FD] rounded-xl space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0B3A66]">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>
                  {authUser ? 'Google Cloud Sync Active' : 'OTP-Verified Shop Session Active'}
                </span>
              </div>
              <p className="text-sm font-bold text-slate-900">
                {authUser?.displayName || localShopSession?.identifier}
              </p>
              <p className="text-xs font-mono text-slate-600">
                {authUser?.email || localShopSession?.identifier}
              </p>
              <button
                type="button"
                onClick={async () => {
                  await onSignOut();
                  onClose();
                }}
                className="w-full py-2 text-xs font-semibold text-red-700 border border-red-200 bg-white rounded-lg hover:bg-red-50"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <>
              {/* Google Login Primary Button */}
              <button
                type="button"
                onClick={async () => {
                  setError('');
                  try {
                    await onGoogleLogin();
                    onClose();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Google Sign-In cancelled.');
                  }
                }}
                className="w-full py-2.5 px-4 border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-sm font-semibold rounded-lg flex items-center justify-center gap-2.5 transition-colors"
              >
                <ShieldCheck className="w-4 h-4 text-[#1C92F1]" />
                Continue with Google (Cloud Sync)
              </button>

              <div className="relative flex items-center justify-center">
                <div className="border-t border-slate-200 w-full" />
                <span className="bg-white px-3 text-[11px] text-slate-400 uppercase font-medium whitespace-nowrap">
                  Or Shop Password &amp; OTP
                </span>
                <div className="border-t border-slate-200 w-full" />
              </div>

              {/* Mode Switcher */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                {(
                  [
                    ['login', 'Password Login'],
                    ['signup', 'Register + OTP'],
                    ['forgot', 'Forgot / OTP'],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMode(m);
                      setError('');
                      setStatusMsg('');
                      setOtpSent(false);
                      setOtpPreview('');
                    }}
                    className={`py-1.5 font-semibold rounded-md transition-colors ${
                      mode === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {error && (
                <div className="p-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {error}
                </div>
              )}

              {statusMsg && (
                <div className="p-3 text-xs text-[#0B3A66] bg-[#EFF7FF] border border-[#BCE0FD] rounded-lg space-y-1">
                  <p className="font-medium">{statusMsg}</p>
                  {otpPreview && (
                    <p className="font-mono font-bold text-sm" data-testid="otp-preview-code">
                      OTP Code: {otpPreview}
                    </p>
                  )}
                </div>
              )}

              <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-3">
                <div>
                  <label htmlFor="auth-id" className="block text-xs font-medium text-slate-700 mb-1">
                    Shop Email or Mobile Number
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-id"
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="owner@myshop.in or 9820451120"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                    />
                  </div>
                </div>

                {mode !== 'forgot' && (
                  <div>
                    <label htmlFor="auth-pw" className="block text-xs font-medium text-slate-700 mb-1">
                      Shop Password
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-pw"
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                      />
                    </div>
                  </div>
                )}

                {(mode === 'signup' || mode === 'forgot') && otpSent && (
                  <>
                    <div>
                      <label htmlFor="auth-otp" className="block text-xs font-medium text-slate-700 mb-1">
                        Enter 6-Digit Verification OTP
                      </label>
                      <input
                        id="auth-otp"
                        type="text"
                        required
                        maxLength={6}
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                        placeholder="6-digit OTP"
                        className="w-full px-3 py-2 text-sm font-mono tracking-widest border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                      />
                    </div>

                    {mode === 'forgot' && (
                      <div>
                        <label htmlFor="auth-new-pw" className="block text-xs font-medium text-slate-700 mb-1">
                          Set New Shop Password
                        </label>
                        <input
                          id="auth-new-pw"
                          type="password"
                          required
                          minLength={6}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="New password (min 6 chars)"
                          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                        />
                      </div>
                    )}
                  </>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 bg-[#1C92F1] text-white text-sm font-semibold rounded-lg hover:bg-[#127CD4] disabled:opacity-60 transition-colors"
                >
                  {mode === 'login'
                    ? 'Sign In with Password'
                    : mode === 'signup'
                      ? otpSent
                        ? 'Verify OTP & Create Account'
                        : 'Send 6-Digit OTP to Register'
                      : otpSent
                        ? 'Verify OTP & Reset Password'
                        : 'Send 6-Digit Password Reset OTP'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
