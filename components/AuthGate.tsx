import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
    Lock,
    Mail,
    Eye,
    EyeOff,
    Calendar,
    AlertTriangle,
    CheckCircle2,
    Loader2,
    Globe,
    FileSpreadsheet,
    ChevronDown,
    ChevronUp,
    LogOut,
    ArrowRight
} from 'lucide-react';
import { Language } from '../types';
import { CONSTANTS } from '../constants';
import {
    signInWithPassword,
    requestPasswordReset,
    googleSignIn,
    appSignOut
} from '../utils/googleAuth';

interface Props {
    lang: Language;
    setLang: (l: Language) => void;
    rememberedUser?: User | null;
    onUnlocked: (user: User, accessToken?: string | null) => void;
    onContinueLocal?: () => void;
}

const GoogleMark = () => (
    <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="20" height="20" style={{ display: 'block' }}>
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        <path fill="none" d="M0 0h48v48H0z" />
    </svg>
);

export const AuthGate: React.FC<Props> = ({
    lang,
    setLang,
    rememberedUser = null,
    onUnlocked,
    onContinueLocal
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];
    const [email, setEmail] = useState(rememberedUser?.email || '');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [showEmailForm, setShowEmailForm] = useState(false);
    const [isGoogleLoading, setIsGoogleLoading] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isSendingReset, setIsSendingReset] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [infoMsg, setInfoMsg] = useState<string | null>(null);

    const mapAuthError = (err: unknown): string => {
        const code = (err as { code?: string })?.code || '';
        switch (code) {
            case 'auth/invalid-credential':
            case 'auth/wrong-password':
            case 'auth/user-not-found':
            case 'auth/invalid-email':
                return t.auth_error_invalid;
            case 'auth/too-many-requests':
                return t.auth_error_too_many;
            case 'auth/operation-not-allowed':
                return t.auth_error_disabled;
            case 'auth/network-request-failed':
                return t.auth_error_network;
            case 'auth/popup-blocked':
                return lang === 'ja'
                    ? 'ポップアップがブロックされました。ブラウザのポップアップ許可を確認して再試行してください。'
                    : 'Sign-in pop-up was blocked. Please allow pop-ups and try again.';
            case 'auth/popup-closed-by-user':
            case 'auth/cancelled-popup-request':
                return lang === 'ja'
                    ? 'サインインがキャンセルされました。'
                    : 'Sign-in was cancelled.';
            default:
                return t.auth_error_generic;
        }
    };

    const handleGoogleContinue = async (switchAccount = false) => {
        setIsGoogleLoading(true);
        setErrorMsg(null);
        setInfoMsg(null);
        try {
            const result = await googleSignIn({ switchAccount });
            onUnlocked(result.user, result.accessToken);
        } catch (err) {
            setErrorMsg(mapAuthError(err));
        } finally {
            setIsGoogleLoading(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email.trim() || !password) return;

        setIsSubmitting(true);
        setErrorMsg(null);
        setInfoMsg(null);
        try {
            const user = await signInWithPassword(email, password);
            setPassword('');
            onUnlocked(user, null);
        } catch (err) {
            setErrorMsg(mapAuthError(err));
        } finally {
            setIsSubmitting(false);
        }
    };

    const handlePasswordReset = async () => {
        setErrorMsg(null);
        setInfoMsg(null);
        if (!email.trim()) {
            setErrorMsg(t.auth_reset_need_email);
            return;
        }
        setIsSendingReset(true);
        try {
            await requestPasswordReset(email);
            setInfoMsg(t.auth_reset_sent);
        } catch (err) {
            const code = (err as { code?: string })?.code || '';
            if (code === 'auth/operation-not-allowed' || code === 'auth/network-request-failed' || code === 'auth/too-many-requests') {
                setErrorMsg(mapAuthError(err));
            } else if (code === 'auth/invalid-email') {
                setErrorMsg(t.auth_error_invalid);
            } else {
                setInfoMsg(t.auth_reset_sent);
            }
        } finally {
            setIsSendingReset(false);
        }
    };

    const handleSwitchOut = async () => {
        setErrorMsg(null);
        setInfoMsg(null);
        await appSignOut();
    };

    return (
        <div className="min-h-screen w-full bg-[#EBEFF3] flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-[#ADB9C9] overflow-hidden">
                {/* Top brand bar */}
                <div className="bg-gradient-to-r from-[#0081D5] to-[#0069ad] px-6 py-5 text-white flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 bg-white/15 rounded-xl flex-shrink-0">
                            <Calendar size={22} />
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-lg font-brand font-medium leading-tight truncate">
                                Yearly Scheduler for Tutors
                            </h1>
                            <p className="text-xs text-white/85 mt-0.5 truncate">
                                {lang === 'ja' ? '年間レッスンプランナー' : 'Annual lesson planner'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setLang(lang === 'en' ? 'ja' : 'en')}
                        className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition-colors flex items-center gap-1 text-xs font-bold flex-shrink-0"
                    >
                        <Globe size={14} /> {lang === 'en' ? 'EN' : 'JP'}
                    </button>
                </div>

                {/* Body */}
                <div className="p-6 space-y-5">
                    {rememberedUser ? (
                        <div className="space-y-1.5">
                            <h2 className="text-base font-bold text-[#374355]">
                                {lang === 'ja' ? 'おかえりなさい' : 'Welcome back'}
                            </h2>
                            <p className="text-sm text-[#53657D] leading-relaxed">
                                {lang === 'ja'
                                    ? `${rememberedUser.email || 'Googleアカウント'} で続行します。ワンクリックで Google スプレッドシートとカレンダーの同期を有効にできます。`
                                    : `Signed in as ${rememberedUser.email || 'your account'}. Reconnect with one click to sync Google Sheets and Calendar.`}
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-1.5">
                            <h2 className="text-base font-bold text-[#374355]">
                                {lang === 'ja' ? 'ワンクリックでサインイン' : 'One-step sign-in'}
                            </h2>
                            <p className="text-sm text-[#53657D] leading-relaxed">
                                {lang === 'ja'
                                    ? 'Google アカウントでログインすると、許可のもとでスプレッドシートとカレンダー同期もまとめて接続されます。'
                                    : 'Sign in once with Google to open your schedule and connect Google Sheets and Calendar sync with your permission.'}
                            </p>
                        </div>
                    )}

                    {errorMsg && (
                        <div className="p-3 rounded-xl bg-[#D1335B]/10 border border-[#D1335B]/30 text-xs font-bold text-[#D1335B] flex items-start gap-2">
                            <AlertTriangle size={15} className="flex-shrink-0 mt-0.5" />
                            <span>{errorMsg}</span>
                        </div>
                    )}

                    {infoMsg && (
                        <div className="p-3 rounded-xl bg-[#03BD5B]/10 border border-[#03BD5B]/30 text-xs font-bold text-[#028741] flex items-start gap-2">
                            <CheckCircle2 size={15} className="flex-shrink-0 mt-0.5" />
                            <span>{infoMsg}</span>
                        </div>
                    )}

                    {/* Primary 1-Click Official Google Button */}
                    <div className="space-y-2.5">
                        <button
                            type="button"
                            onClick={() => handleGoogleContinue(false)}
                            disabled={isGoogleLoading || isSubmitting}
                            className="w-full flex items-center justify-center gap-3 px-5 py-3 bg-white border border-[#747775]/45 rounded-lg shadow-sm hover:shadow hover:bg-[#f8f9fa] active:bg-[#f1f3f4] transition-all text-[#1f1f1f] text-sm font-medium disabled:opacity-60"
                        >
                            {isGoogleLoading ? <Loader2 size={18} className="animate-spin text-[#0081D5]" /> : <GoogleMark />}
                            <span>
                                {isGoogleLoading
                                    ? (lang === 'ja' ? '接続中...' : 'Signing in...')
                                    : rememberedUser
                                        ? (lang === 'ja' ? 'Google で続行' : 'Continue with Google')
                                        : (lang === 'ja' ? 'Google でサインイン' : 'Sign in with Google')}
                            </span>
                        </button>

                        {rememberedUser && onContinueLocal && (
                            <button
                                type="button"
                                onClick={onContinueLocal}
                                disabled={isGoogleLoading}
                                className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-[#53657D] hover:text-[#374355] hover:bg-[#EBEFF3] transition-colors"
                            >
                                <span>{lang === 'ja' ? '今はオフラインでスケジュールを開く' : 'Open schedule without syncing for now'}</span>
                                <ArrowRight size={13} />
                            </button>
                        )}
                    </div>

                    {rememberedUser ? (
                        <div className="flex items-center justify-between pt-2 border-t border-[#EBEFF3] text-xs">
                            <button
                                type="button"
                                onClick={() => handleGoogleContinue(true)}
                                disabled={isGoogleLoading}
                                className="font-bold text-[#0081D5] hover:underline"
                            >
                                {lang === 'ja' ? '別のGoogleアカウントを使用' : 'Use another Google account'}
                            </button>
                            <button
                                type="button"
                                onClick={handleSwitchOut}
                                className="text-[#53657D] hover:text-[#D1335B] font-medium flex items-center gap-1"
                            >
                                <LogOut size={12} /> {lang === 'ja' ? 'サインアウト' : 'Sign out'}
                            </button>
                        </div>
                    ) : (
                        <>
                            {/* Collapsible Email & Password fallback */}
                            <div className="border-t border-[#EBEFF3] pt-3">
                                <button
                                    type="button"
                                    onClick={() => setShowEmailForm(v => !v)}
                                    className="w-full flex items-center justify-between text-xs font-bold text-[#53657D] hover:text-[#374355] py-1"
                                >
                                    <span>{lang === 'ja' ? 'メールとパスワードでサインイン' : 'Or sign in with email & password'}</span>
                                    {showEmailForm ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                                </button>

                                {showEmailForm && (
                                    <form onSubmit={handleSubmit} className="space-y-3.5 pt-3">
                                        <div className="space-y-1">
                                            <label htmlFor="auth-email" className="block text-xs font-bold text-[#374355]">
                                                {t.auth_email_label}
                                            </label>
                                            <div className="relative">
                                                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8393A7]" />
                                                <input
                                                    id="auth-email"
                                                    type="email"
                                                    autoComplete="email"
                                                    required
                                                    value={email}
                                                    onChange={(e) => setEmail(e.target.value)}
                                                    placeholder={t.auth_email_placeholder}
                                                    className="w-full pl-9 pr-3 py-2 text-sm border border-[#ADB9C9] rounded-lg bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] focus:border-[#0081D5] outline-none"
                                                />
                                            </div>
                                        </div>

                                        <div className="space-y-1">
                                            <div className="flex items-center justify-between">
                                                <label htmlFor="auth-password" className="block text-xs font-bold text-[#374355]">
                                                    {t.auth_password_label}
                                                </label>
                                                <button
                                                    type="button"
                                                    onClick={handlePasswordReset}
                                                    disabled={isSendingReset || isSubmitting}
                                                    className="text-xs font-bold text-[#0081D5] hover:underline disabled:opacity-50"
                                                >
                                                    {t.auth_reset_btn}
                                                </button>
                                            </div>
                                            <div className="relative">
                                                <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8393A7]" />
                                                <input
                                                    id="auth-password"
                                                    type={showPassword ? 'text' : 'password'}
                                                    autoComplete="current-password"
                                                    required
                                                    value={password}
                                                    onChange={(e) => setPassword(e.target.value)}
                                                    placeholder={t.auth_password_placeholder}
                                                    className="w-full pl-9 pr-10 py-2 text-sm border border-[#ADB9C9] rounded-lg bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] focus:border-[#0081D5] outline-none"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => setShowPassword(v => !v)}
                                                    aria-label={showPassword ? t.auth_hide_password : t.auth_show_password}
                                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#8393A7] hover:text-[#374355]"
                                                >
                                                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                                </button>
                                            </div>
                                        </div>

                                        <button
                                            type="submit"
                                            disabled={isSubmitting || !email.trim() || !password}
                                            className="w-full py-2.5 bg-[#0081D5] hover:bg-[#0071bb] text-white rounded-lg text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-60"
                                        >
                                            {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />}
                                            <span>{isSubmitting ? t.auth_signing_in : t.auth_sign_in_btn}</span>
                                        </button>
                                    </form>
                                )}
                            </div>
                        </>
                    )}

                    <div className="bg-[#EBEFF3]/65 border border-[#ADB9C9]/70 rounded-xl p-3 flex items-start gap-2.5 text-xs text-[#53657D]">
                        <FileSpreadsheet size={15} className="text-[#0F9D58] flex-shrink-0 mt-0.5" />
                        <p className="leading-relaxed">
                            {lang === 'ja'
                                ? '各アカウントのスケジュールはブラウザとご自身の Google スプレッドシート・カレンダーにのみ保存されます。'
                                : 'Your schedule stays tied to your own browser and Google account — Sheets and Calendar sync is only used with your permission.'}
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
};
