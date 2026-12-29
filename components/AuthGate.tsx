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
    FileSpreadsheet
} from 'lucide-react';
import { Language } from '../types';
import { CONSTANTS } from '../constants';
import { signInWithPassword, requestPasswordReset } from '../utils/googleAuth';

interface Props {
    lang: Language;
    setLang: (l: Language) => void;
    onUnlocked: (user: User) => void;
}

export const AuthGate: React.FC<Props> = ({ lang, setLang, onUnlocked }) => {
    const t = CONSTANTS.TRANSLATIONS[lang];
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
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
            default:
                return t.auth_error_generic;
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
            onUnlocked(user);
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
                // Keep message generic so account existence is not disclosed
                setInfoMsg(t.auth_reset_sent);
            }
        } finally {
            setIsSendingReset(false);
        }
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
                            <p className="text-xs text-white/85 flex items-center gap-1 mt-0.5">
                                <Lock size={11} /> {t.auth_title}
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

                {/* Form body */}
                <div className="p-6 space-y-5">
                    <p className="text-sm text-[#53657D] leading-relaxed">{t.auth_subtitle}</p>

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

                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="space-y-1.5">
                            <label htmlFor="auth-email" className="block text-xs font-bold text-[#374355] uppercase tracking-wide">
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
                                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#ADB9C9] rounded-lg bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] focus:border-[#0081D5] outline-none"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                                <label htmlFor="auth-password" className="block text-xs font-bold text-[#374355] uppercase tracking-wide">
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
                                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-[#ADB9C9] rounded-lg bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] focus:border-[#0081D5] outline-none"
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

                    <div className="bg-[#EBEFF3]/70 border border-[#ADB9C9] rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-[#53657D]">
                        <FileSpreadsheet size={16} className="text-[#0F9D58] flex-shrink-0 mt-0.5" />
                        <p className="leading-relaxed">{t.auth_setup_hint}</p>
                    </div>
                </div>
            </div>
        </div>
    );
};
