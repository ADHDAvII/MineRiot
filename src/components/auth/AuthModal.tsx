import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { ConfirmationResult } from 'firebase/auth';
import { 
  X, 
  Mail, 
  Lock, 
  Phone, 
  KeyRound, 
  AlertCircle, 
  CheckCircle2, 
  Loader2, 
  ShieldCheck,
  UserCheck
} from 'lucide-react';
import { PasswordInput } from '../common/PasswordInput';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type AuthMethod = 'email' | 'google' | 'phone';

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose }) => {
  const {
    user,
    userProfile,
    signInWithEmail,
    signInWithGoogle,
    sendPhoneOtp,
    verifyPhoneOtp,
    signOut,
    authError,
    clearAuthError,
    isFirebaseConfigured,
    profileLoadError
  } = useAuth();

  const [activeTab, setActiveTab] = useState<AuthMethod>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  
  // Phone Auth state
  const [phoneNumber, setPhoneNumber] = useState('+91');
  const [verificationCode, setVerificationCode] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [phoneStep, setPhoneStep] = useState<'send' | 'verify'>('send');

  const [loading, setLoading] = useState(false);
  const [localMessage, setLocalMessage] = useState<string | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // Keyboard navigation & accessibility handlers
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
    }
  }, [onClose]);

  useEffect(() => {
    if (isOpen) {
      clearAuthError();
      setLocalMessage(null);
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, handleKeyDown, clearAuthError]);

  if (!isOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  const scheduleClose = (delay = 750) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      onClose();
    }, delay);
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setLocalMessage(null);
    try {
      await signInWithEmail(email, password);
      setLocalMessage('Sign-in successful. Checking administrator-approved access…');
      scheduleClose();
    } catch {
      // Handled by auth context
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setLoading(true);
    setLocalMessage(null);
    try {
      await signInWithGoogle();
      setLocalMessage('Sign-in successful. Checking administrator-approved access…');
      scheduleClose();
    } catch {
      // Handled by auth context
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phoneNumber.trim().replace(/\s+/g, '');
    if (!cleanPhone || cleanPhone.length < 8) {
      setLocalMessage('Please enter a valid phone number with country code (e.g., +919876543210)');
      return;
    }
    setLoading(true);
    setLocalMessage(null);
    try {
      const confirmation = await sendPhoneOtp(cleanPhone, 'recaptcha-container');
      setConfirmationResult(confirmation);
      setPhoneStep('verify');
      setLocalMessage('SMS verification code sent! Enter the 6-digit OTP below.');
    } catch {
      // Handled by auth context
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmationResult || !verificationCode) return;
    setLoading(true);
    setLocalMessage(null);
    try {
      await verifyPhoneOtp(confirmationResult, verificationCode.trim());
      setLocalMessage('Sign-in successful. Checking administrator-approved access…');
      scheduleClose();
    } catch {
      // Handled by auth context
    } finally {
      setLoading(false);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 animate-in fade-in duration-200"
      onClick={handleBackdropClick}
      aria-hidden="false"
    >
      <div 
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className="bg-[#1a1e28] border border-[#282e3e] w-full max-w-md rounded-xl shadow-2xl overflow-hidden flex flex-col focus:outline-hidden"
        tabIndex={-1}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#282e3e] flex items-center justify-between bg-[#141721]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#f39200] text-[#11141a] flex items-center justify-center font-bold shadow-[0_0_12px_rgba(243,146,0,0.35)]" aria-hidden="true">
              <ShieldCheck className="w-5 h-5 text-[#11141a]" />
            </div>
            <div>
              <h2 id="auth-modal-title" className="text-white font-bold text-sm tracking-wide">
                    {user ? 'ACCOUNT ACCESS' : 'SIGN IN'}
              </h2>
              <p className="text-[11px] text-[#8f9cae]">
                Firebase Auth • Project: <span className="text-[#f39200] font-mono">mineriotadhd</span>
              </p>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="text-[#8f9cae] hover:text-white p-1.5 rounded-md transition-colors cursor-pointer focus:ring-2 focus:ring-[#f39200]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex-1 overflow-y-auto">
          {/* User already signed in */}
          {user ? (
            <div className="space-y-4">
              <div className="bg-[#11141a] border border-[#282e3e] rounded-lg p-4 flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-[#f39200]/20 border border-[#f39200]/40 text-[#f39200] font-bold text-lg flex items-center justify-center shrink-0">
                  {(userProfile?.displayName || user.displayName || 'U').slice(0, 2).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-white font-semibold text-sm truncate flex items-center gap-1.5">
                    {userProfile?.displayName || user.displayName || user.email || user.phoneNumber || 'Authenticated account'}
                    <UserCheck className="w-4 h-4 text-[#00c087] shrink-0" aria-label="Authenticated identity" />
                  </div>
                  <div className="text-[#8f9cae] text-xs truncate">
                    {user.email || user.phoneNumber || 'Authenticated account'}
                  </div>
                  <div className={`text-[10px] font-mono mt-0.5 ${userProfile ? 'text-[#00c087]' : 'text-amber-300'}`}>
                    {userProfile
                      ? `Role: ${userProfile.role.toUpperCase()} • ${userProfile.nodeName}`
                      : 'Pending administrator approval — no site data access'}
                  </div>
                </div>
              </div>

              {profileLoadError && (
                <div role="alert" className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                  {profileLoadError}
                </div>
              )}

              <div className="bg-[#11141a] border border-[#282e3e] rounded-lg p-3 text-xs space-y-1.5 font-mono text-[#8f9cae]">
                <div><span className="text-white">UID:</span> {user.uid}</div>
                <div><span className="text-white">Provider:</span> {user.providerData[0]?.providerId || 'firebase'}</div>
                <div><span className="text-white">Database:</span> Cloud Firestore (Connected)</div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  onClose();
                }}
                className="w-full py-2.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 border border-rose-500/40 font-semibold rounded-lg text-xs transition-colors cursor-pointer focus:ring-2 focus:ring-rose-500"
              >
                Sign Out Operator
              </button>
            </div>
          ) : !isFirebaseConfigured ? (
            <div className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-100">
              <div className="font-semibold">Firebase is not configured</div>
              <p className="mt-1 text-xs text-amber-100/80">
                Local development runs in simulation demo mode. Configure Firebase to enable sign-in and approved site access.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Auth Method Navigation Tabs */}
              <div 
                role="tablist" 
                aria-label="Authentication methods"
                className="grid grid-cols-3 gap-1 bg-[#11141a] p-1 rounded-lg border border-[#282e3e]"
              >
                <button
                  type="button"
                  role="tab"
                  id="tab-email"
                  aria-selected={activeTab === 'email'}
                  aria-controls="panel-email"
                  onClick={() => { setActiveTab('email'); clearAuthError(); }}
                  className={`py-2 text-xs font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer focus:ring-2 focus:ring-[#f39200] ${
                    activeTab === 'email'
                      ? 'bg-[#f39200] text-[#11141a] shadow-sm'
                      : 'text-[#8f9cae] hover:text-white'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                  Email
                </button>
                <button
                  type="button"
                  role="tab"
                  id="tab-google"
                  aria-selected={activeTab === 'google'}
                  aria-controls="panel-google"
                  onClick={() => { setActiveTab('google'); clearAuthError(); }}
                  className={`py-2 text-xs font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer focus:ring-2 focus:ring-[#f39200] ${
                    activeTab === 'google'
                      ? 'bg-[#f39200] text-[#11141a] shadow-sm'
                      : 'text-[#8f9cae] hover:text-white'
                  }`}
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="currentColor" d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"/>
                  </svg>
                  Google
                </button>
                <button
                  type="button"
                  role="tab"
                  id="tab-phone"
                  aria-selected={activeTab === 'phone'}
                  aria-controls="panel-phone"
                  onClick={() => { setActiveTab('phone'); clearAuthError(); }}
                  className={`py-2 text-xs font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 cursor-pointer focus:ring-2 focus:ring-[#f39200] ${
                    activeTab === 'phone'
                      ? 'bg-[#f39200] text-[#11141a] shadow-sm'
                      : 'text-[#8f9cae] hover:text-white'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                  Phone
                </button>
              </div>

              {/* Status / Error Alerts */}
              {authError && (
                <div 
                  role="alert" 
                  aria-live="assertive"
                  className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2 animate-in fade-in"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <div className="font-semibold">Authentication Error</div>
                    <div className="text-[11px] leading-relaxed">{authError}</div>
                  </div>
                </div>
              )}

              {localMessage && (
                <div 
                  role="status" 
                  aria-live="polite"
                  className="p-3 rounded-lg bg-[#00c087]/15 border border-[#00c087]/30 text-[#00c087] text-xs flex items-center gap-2 animate-in fade-in"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{localMessage}</span>
                </div>
              )}

              {/* METHOD 1: Email / Password */}
              {activeTab === 'email' && (
                <form 
                  id="panel-email" 
                  role="tabpanel" 
                  aria-labelledby="tab-email" 
                  onSubmit={handleEmailAuth} 
                  className="space-y-3"
                >
                  <div>
                    <label htmlFor="auth-email-input" className="block text-[11px] text-[#8f9cae] mb-1 font-semibold">
                      OPERATOR EMAIL
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#8f9cae] absolute left-3 top-2.5 pointer-events-none" aria-hidden="true" />
                      <input
                        id="auth-email-input"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="operator@mineriot.internal"
                        className="w-full bg-[#11141a] border border-[#282e3e] focus:border-[#f39200] rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-hidden focus:ring-1 focus:ring-[#f39200]"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="auth-password-input" className="block text-[11px] text-[#8f9cae] mb-1 font-semibold">
                      PASSWORD
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#8f9cae] absolute left-3 top-2.5 z-10 pointer-events-none" aria-hidden="true" />
                      <PasswordInput
                        id="auth-password-input"
                        required
                        minLength={6}
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••••••"
                        inputClassName="w-full bg-[#11141a] border border-[#282e3e] focus:border-[#f39200] rounded-lg pl-9 pr-9 py-2 text-xs text-white placeholder-slate-600 focus:outline-hidden focus:ring-1 focus:ring-[#f39200]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 bg-[#f39200] hover:bg-[#d98200] text-[#11141a] font-bold rounded-lg text-xs transition-colors flex items-center justify-center gap-2 shadow-[0_0_12px_rgba(243,146,0,0.25)] cursor-pointer disabled:opacity-50"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Sign In'}
                  </button>

                  <div className="text-[11px] leading-relaxed text-center text-[#8f9cae] pt-1">
                    Sign-in verifies your identity only. Site access is granted separately after an administrator provisions your account.
                  </div>
                </form>
              )}

              {/* METHOD 2: Google Sign-In */}
              {activeTab === 'google' && (
                <div 
                  id="panel-google" 
                  role="tabpanel" 
                  aria-labelledby="tab-google" 
                  className="space-y-4 text-center py-2"
                >
                  <p className="text-xs text-[#8f9cae]">
                    Authenticate instantly with your Google account authorized for the <span className="text-white font-medium">mineriotadhd</span> project.
                  </p>

                  <button
                    type="button"
                    onClick={handleGoogleAuth}
                    disabled={loading}
                    style={{
                      background: 'linear-gradient(145deg, rgba(var(--demo-accent-rgb), 0.14), var(--demo-panel-raised, var(--demo-panel)))',
                      color: 'var(--demo-text)',
                      borderColor: 'rgba(var(--demo-accent-rgb), 0.36)',
                    }}
                    className="w-full py-2.5 border font-semibold rounded-lg text-xs transition-all flex items-center justify-center gap-2.5 shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                          <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"/>
                          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"/>
                          <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"/>
                          <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/>
                        </svg>
                        <span>Continue with Google</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* METHOD 3: Phone Authentication */}
              {activeTab === 'phone' && (
                <div 
                  id="panel-phone" 
                  role="tabpanel" 
                  aria-labelledby="tab-phone" 
                  className="space-y-3"
                >
                  <div id="recaptcha-container" />

                  {phoneStep === 'send' ? (
                    <form onSubmit={handleSendOtp} className="space-y-3">
                      <div>
                        <label htmlFor="auth-phone-input" className="block text-[11px] text-[#8f9cae] mb-1 font-semibold">
                          PHONE NUMBER (WITH COUNTRY CODE)
                        </label>
                        <div className="relative">
                          <Phone className="w-4 h-4 text-[#8f9cae] absolute left-3 top-2.5 pointer-events-none" aria-hidden="true" />
                          <input
                            id="auth-phone-input"
                            type="tel"
                            required
                            autoComplete="tel"
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(e.target.value)}
                            placeholder="+919876543210"
                            className="w-full bg-[#11141a] border border-[#282e3e] focus:border-[#f39200] rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-hidden focus:ring-1 focus:ring-[#f39200] font-mono"
                          />
                        </div>
                        <p className="text-[10px] text-[#8f9cae] mt-1">
                          Standard E.164 international format (e.g., +91 for India, +1 for USA)
                        </p>
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full py-2.5 bg-[#f39200] hover:bg-[#d98200] text-[#11141a] font-bold rounded-lg text-xs transition-colors flex items-center justify-center gap-2 shadow-[0_0_12px_rgba(243,146,0,0.25)] cursor-pointer disabled:opacity-50"
                      >
                        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Send SMS Verification Code'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyOtp} className="space-y-3">
                      <div>
                        <label htmlFor="auth-otp-input" className="block text-[11px] text-[#8f9cae] mb-1 font-semibold">
                          ENTER 6-DIGIT SMS CODE
                        </label>
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-[#8f9cae] absolute left-3 top-2.5 pointer-events-none" aria-hidden="true" />
                          <input
                            id="auth-otp-input"
                            type="text"
                            required
                            maxLength={6}
                            autoComplete="one-time-code"
                            value={verificationCode}
                            onChange={(e) => setVerificationCode(e.target.value)}
                            placeholder="123456"
                            className="w-full bg-[#11141a] border border-[#282e3e] focus:border-[#f39200] rounded-lg pl-9 pr-3 py-2 text-xs text-white text-center font-mono tracking-widest text-base placeholder-slate-600 focus:outline-hidden focus:ring-1 focus:ring-[#f39200]"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loading || verificationCode.length < 6}
                        className="w-full py-2.5 bg-[#00c087] hover:bg-[#00a876] text-[#11141a] font-bold rounded-lg text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Verify & Log In'}
                      </button>

                      <button
                        type="button"
                        onClick={() => { setPhoneStep('send'); setVerificationCode(''); }}
                        className="w-full text-center text-[11px] text-[#8f9cae] hover:text-white cursor-pointer"
                      >
                        Change phone number
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer info banner */}
        <div className="px-5 py-2.5 bg-[#141721] border-t border-[#282e3e] text-[10px] text-[#8f9cae] flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${isFirebaseConfigured ? 'bg-[#00c087]' : 'bg-amber-400'}`} aria-hidden="true" />
            {isFirebaseConfigured ? 'Firebase Authentication Configured' : 'Local Simulation Demo'}
          </span>
          <span className="font-mono text-white">MINERIOT SECURE AUTH</span>
        </div>
      </div>
    </div>
  );
};
