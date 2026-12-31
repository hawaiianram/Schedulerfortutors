import React, { useMemo, useState } from 'react';
import { Appointment, Language } from '../types';
import { CONSTANTS } from '../constants';
import { Logic } from '../utils/helpers';
import {
    X,
    UserCheck,
    Copy,
    Check,
    Mail,
    MapPin,
    Clock,
    Users,
    Book,
    Calendar,
    Trash2
} from 'lucide-react';

interface Props {
    appt: Appointment;
    dateStr: string;
    onSave: (updatedAppt: Appointment, message?: string) => void;
    onClose: () => void;
    lang: Language;
}

export const SubstituteModal: React.FC<Props> = ({
    appt,
    dateStr,
    onSave,
    onClose,
    lang
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];
    const isCurrentlySub = Boolean(appt.substituteDates && appt.substituteDates.includes(dateStr));
    const existingName = appt.substituteTeachers?.[dateStr] || '';

    const [subName, setSubName] = useState(existingName);
    const [subEmail, setSubEmail] = useState('');
    const [notes, setNotes] = useState('');
    const [copied, setCopied] = useState(false);

    const dateObj = useMemo(() => Logic.parseLocalDate(dateStr), [dateStr]);
    const formattedDate = useMemo(() => {
        const locale = lang === 'ja' ? 'ja-JP' : 'en-US';
        return dateObj.toLocaleDateString(locale, {
            weekday: 'short',
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        });
    }, [dateObj, lang]);

    const timeRange = useMemo(() => {
        const eff = Logic.getEffectiveTime(appt, dateObj.getDay(), dateStr);
        const startMin = eff.startHour * 60 + eff.startMinute;
        const endMin = startMin + eff.durationMinutes;
        const endH = Math.floor(endMin / 60) % 24;
        const endM = endMin % 60;
        return `${Logic.formatTime(eff.startHour, eff.startMinute)} – ${Logic.formatTime(endH, endM)} (${eff.durationMinutes} min)`;
    }, [appt, dateObj, dateStr]);

    const generatedMessage = useMemo(() => {
        const greetingLine = subName.trim()
            ? (lang === 'ja' ? `${subName.trim()} 様` : `${t.sub_msg_greeting} ${subName.trim()},`)
            : (lang === 'ja' ? `${t.sub_msg_greeting}。` : `${t.sub_msg_greeting},`);

        const lines = [
            greetingLine,
            t.sub_msg_intro,
            '',
            `• ${t.sub_msg_class}: ${appt.title || t.new_lesson}`,
            `• ${t.sub_msg_date}: ${formattedDate}`,
            `• ${t.sub_msg_time}: ${timeRange}`
        ];

        if (appt.location) {
            lines.push(`• ${t.sub_msg_location}: ${appt.location}`);
        }
        if (appt.roster && appt.roster.length > 0) {
            lines.push(`• ${t.sub_msg_students}: ${appt.roster.join(', ')}`);
        }
        if (appt.textbooks && appt.textbooks.length > 0) {
            lines.push(`• ${t.sub_msg_textbooks}: ${appt.textbooks.join(', ')}`);
        }
        if (notes.trim()) {
            lines.push(`• ${t.sub_msg_notes}: ${notes.trim()}`);
        }

        lines.push('', t.sub_msg_thanks);
        return lines.join('\n');
    }, [subName, notes, appt, formattedDate, timeRange, lang, t]);

    const [customMessage, setCustomMessage] = useState<string | null>(null);
    const activeMessage = customMessage !== null ? customMessage : generatedMessage;

    const mailtoHref = useMemo(() => {
        const cleanEmail = subEmail.trim().replace(/[\r\n]/g, '');
        const validEmail = cleanEmail === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
        const recipient = validEmail ? encodeURIComponent(cleanEmail) : '';
        const subject = encodeURIComponent(`${t.sub_email_subject_prefix} ${appt.title || t.new_lesson} (${dateStr})`);
        const body = encodeURIComponent(activeMessage);
        return `mailto:${recipient}?subject=${subject}&body=${body}`;
    }, [subEmail, t.sub_email_subject_prefix, appt.title, t.new_lesson, dateStr, activeMessage]);

    const handleCopy = async () => {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(activeMessage);
            } else {
                const ta = document.createElement('textarea');
                ta.value = activeMessage;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            // Fallback silently if clipboard permission is blocked
        }
    };

    const handleSaveAndMark = () => {
        const nextDates = Array.from(new Set([...(appt.substituteDates || []), dateStr])).sort();
        const nextTeachers: Record<string, string> = { ...(appt.substituteTeachers || {}) };
        const trimmedName = subName.trim();
        if (trimmedName) {
            nextTeachers[dateStr] = trimmedName;
        } else {
            delete nextTeachers[dateStr];
        }

        const updated: Appointment = {
            ...appt,
            substituteDates: nextDates,
            substituteTeachers: Object.keys(nextTeachers).length > 0 ? nextTeachers : undefined
        };
        const label = trimmedName ? `${dateStr} (${trimmedName})` : dateStr;
        onSave(updated, `${t.sub_saved_toast} ${label}`);
        onClose();
    };

    const handleRemoveSubstitute = () => {
        const nextDates = (appt.substituteDates || []).filter(d => d !== dateStr);
        const nextTeachers: Record<string, string> = { ...(appt.substituteTeachers || {}) };
        delete nextTeachers[dateStr];

        const updated: Appointment = {
            ...appt,
            substituteDates: nextDates,
            substituteTeachers: Object.keys(nextTeachers).length > 0 ? nextTeachers : undefined
        };
        onSave(updated, `${t.sub_removed_toast} ${dateStr}`);
        onClose();
    };

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 modal-enter">
            <div className="bg-white rounded-2xl shadow-2xl border border-[#ADB9C9] w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
                {/* Header */}
                <div className="px-5 py-4 bg-[#374355] text-white flex items-center justify-between gap-3 flex-shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 rounded-xl bg-white/15 flex-shrink-0">
                            <UserCheck size={20} />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-base font-bold leading-tight truncate">{t.sub_modal_title}</h2>
                            <p className="text-xs text-white/80 truncate">{t.sub_modal_subtitle}</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg hover:bg-white/15 transition-colors flex-shrink-0"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                    {/* Lesson snapshot */}
                    <div className="bg-[#EBEFF3]/70 border border-[#ADB9C9] rounded-xl p-3.5 space-y-1.5">
                        <div className="font-bold text-sm text-[#374355]">{appt.title || t.new_lesson}</div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#53657D]">
                            <span className="flex items-center gap-1"><Calendar size={12} /> {formattedDate}</span>
                            <span className="flex items-center gap-1"><Clock size={12} /> {timeRange}</span>
                            {appt.location && <span className="flex items-center gap-1"><MapPin size={12} /> {appt.location}</span>}
                            {appt.roster?.length > 0 && (
                                <span className="flex items-center gap-1"><Users size={12} /> {appt.roster.length} {t.sub_msg_students}</span>
                            )}
                            {appt.textbooks && appt.textbooks.length > 0 && (
                                <span className="flex items-center gap-1"><Book size={12} /> {appt.textbooks.join(', ')}</span>
                            )}
                        </div>
                    </div>

                    {/* Sub Teacher Inputs */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <label htmlFor="sub-name" className="block text-xs font-bold text-[#374355]">
                                {t.sub_name_label}
                            </label>
                            <input
                                id="sub-name"
                                type="text"
                                value={subName}
                                onChange={(e) => { setSubName(e.target.value); setCustomMessage(null); }}
                                placeholder={t.sub_name_placeholder}
                                className="w-full px-3 py-2 text-sm border border-[#ADB9C9] rounded-lg bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                            />
                        </div>
                        <div className="space-y-1">
                            <label htmlFor="sub-email" className="block text-xs font-bold text-[#374355]">
                                {t.sub_email_label}
                            </label>
                            <input
                                id="sub-email"
                                type="email"
                                value={subEmail}
                                onChange={(e) => setSubEmail(e.target.value)}
                                placeholder={t.sub_email_placeholder}
                                className="w-full px-3 py-2 text-sm border border-[#ADB9C9] rounded-lg bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                            />
                        </div>
                    </div>

                    <div className="space-y-1">
                        <label htmlFor="sub-notes" className="block text-xs font-bold text-[#374355]">
                            {t.sub_notes_label}
                        </label>
                        <input
                            id="sub-notes"
                            type="text"
                            value={notes}
                            onChange={(e) => { setNotes(e.target.value); setCustomMessage(null); }}
                            placeholder={t.sub_notes_placeholder}
                            className="w-full px-3 py-2 text-sm border border-[#ADB9C9] rounded-lg bg-white text-[#374355] focus:ring-2 focus:ring-[#0081D5] outline-none"
                        />
                    </div>

                    {/* Editable Handoff Message */}
                    <div className="space-y-1.5">
                        <label htmlFor="sub-message" className="block text-xs font-bold text-[#374355]">
                            {t.sub_message_label}
                        </label>
                        <textarea
                            id="sub-message"
                            rows={7}
                            value={activeMessage}
                            onChange={(e) => setCustomMessage(e.target.value)}
                            className="w-full px-3 py-2 text-xs leading-relaxed border border-[#ADB9C9] rounded-lg bg-[#EBEFF3]/30 text-[#374355] focus:bg-white focus:ring-2 focus:ring-[#0081D5] outline-none font-mono"
                        />
                    </div>

                    {/* Share Buttons */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                            type="button"
                            onClick={handleCopy}
                            className={`py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors ${
                                copied
                                    ? 'bg-[#03BD5B]/15 text-[#028741] border-[#03BD5B]'
                                    : 'bg-[#EBEFF3] hover:bg-[#C9D3DF] text-[#374355] border-[#ADB9C9]'
                            }`}
                        >
                            {copied ? <Check size={14} /> : <Copy size={14} />}
                            {copied ? t.copied : t.sub_copy_msg_btn}
                        </button>

                        <a
                            href={mailtoHref}
                            className="py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 bg-[#0081D5]/10 hover:bg-[#0081D5]/20 text-[#0081D5] border border-[#0081D5]/30 transition-colors"
                        >
                            <Mail size={14} />
                            {t.sub_email_draft_btn}
                        </a>
                    </div>
                </div>

                {/* Footer Actions */}
                <div className="px-5 py-3.5 bg-gray-50 border-t border-[#EBEFF3] flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
                    {isCurrentlySub ? (
                        <button
                            type="button"
                            onClick={handleRemoveSubstitute}
                            className="px-3 py-2 rounded-lg text-xs font-bold text-[#D1335B] hover:bg-[#D1335B]/10 flex items-center gap-1.5 transition-colors"
                        >
                            <Trash2 size={14} />
                            {t.sub_remove_btn}
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-3 py-2 rounded-lg text-xs font-bold text-[#53657D] hover:bg-[#EBEFF3] transition-colors"
                        >
                            {t.cancel_btn}
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={handleSaveAndMark}
                        className="px-4 py-2 rounded-lg bg-[#374355] hover:bg-[#2a3342] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
                    >
                        <UserCheck size={15} />
                        {t.sub_save_mark_btn}
                    </button>
                </div>
            </div>
        </div>
    );
};
