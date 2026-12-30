import React, { useMemo, useState } from 'react';
import {
    Appointment,
    ClientProfile,
    ClientType,
    Language,
    OneOffBlackout,
    PersonalHolidays,
    ProgramQuota,
    RecurringBlackout
} from '../types';
import { CONSTANTS } from '../constants';
import { Logic } from '../utils/helpers';
import {
    Building2,
    Home,
    Plus,
    Pencil,
    Trash2,
    CheckCircle2,
    AlertTriangle,
    FileText,
    Calendar,
    Share2,
    Check,
    ChevronDown,
    ChevronRight,
    X,
    CalendarOff,
    MapPin,
    ExternalLink
} from 'lucide-react';
import { MiniCalendarDatePicker } from './MiniCalendarDatePicker';

interface Props {
    clients: ClientProfile[];
    appointments: Appointment[];
    effectiveHolidays: PersonalHolidays;
    academicYearStart: number;
    messageTemplate: string;
    onUpsertClient: (client: ClientProfile, assignedClassIds: string[]) => void;
    onDeleteClient: (clientId: string) => void;
    onBulkUpdateAppointments?: (updated: Appointment[]) => void;
    onShowToast?: (msg: string, type?: 'success' | 'error') => void;
    onOpenPdfExport?: (appts: Appointment[], client?: ClientProfile) => void;
    lang: Language;
}

const makeEmptyDraft = (): ClientProfile => ({
    id: Math.random().toString(36).slice(2, 10),
    name: '',
    type: 'dispatch',
    defaultLocation: '',
    defaultColor: undefined,
    language: 'ja',
    exportNote: '',
    exportFooter: '',
    calendarPrefix: '',
    skipNationalHolidays: true,
    observeObon: true,
    observeSummerVacation: false,
    skipFifthWeek: false,
    programQuotas: [],
    recurringBlackouts: [],
    oneOffBlackouts: []
});

export const ClientManager: React.FC<Props> = ({
    clients,
    appointments,
    effectiveHolidays,
    academicYearStart,
    messageTemplate,
    onUpsertClient,
    onDeleteClient,
    onBulkUpdateAppointments,
    onShowToast,
    onOpenPdfExport,
    lang
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];
    const [editingDraft, setEditingDraft] = useState<ClientProfile | null>(null);
    const [assignedIds, setAssignedIds] = useState<string[]>([]);
    const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    // Inline form inputs for adding recurring / one-off blackout periods
    const [recLabel, setRecLabel] = useState('');
    const [recStartM, setRecStartM] = useState(8);
    const [recStartD, setRecStartD] = useState(1);
    const [recEndM, setRecEndM] = useState(8);
    const [recEndD, setRecEndD] = useState(31);

    const [oneLabel, setOneLabel] = useState('');
    const [oneStart, setOneStart] = useState(`${academicYearStart}-04-01`);
    const [oneEnd, setOneEnd] = useState(`${academicYearStart}-04-01`);

    const [quotaName, setQuotaName] = useState('');
    const [quotaLessons, setQuotaLessons] = useState(42);

    const openNewClient = () => {
        setEditingDraft(makeEmptyDraft());
        setAssignedIds([]);
        setRecLabel('');
        setOneLabel('');
        setQuotaName('');
        setQuotaLessons(42);
    };

    const openEditClient = (client: ClientProfile) => {
        setEditingDraft({
            ...client,
            programQuotas: [...(client.programQuotas || [])],
            recurringBlackouts: [...(client.recurringBlackouts || [])],
            oneOffBlackouts: [...(client.oneOffBlackouts || [])]
        });
        setAssignedIds(appointments.filter(a => a.clientId === client.id).map(a => a.id));
        setRecLabel('');
        setOneLabel('');
        setQuotaName('');
        setQuotaLessons(42);
    };

    const addStandardQuotas = () => {
        if (!editingDraft) return;
        const defaults: Array<{ name: string; annualLessons: number }> = lang === 'ja'
            ? [
                { name: '一般グループ', annualLessons: 42 },
                { name: '隔週（週A/B）', annualLessons: 21 },
                { name: '週2回', annualLessons: 84 },
                { name: '週3回', annualLessons: 28 }
            ]
            : [
                { name: 'General Group', annualLessons: 42 },
                { name: 'Bi-weekly', annualLessons: 21 },
                { name: 'Twice a week', annualLessons: 84 },
                { name: '3 times a week', annualLessons: 28 }
            ];
        const existing = editingDraft.programQuotas || [];
        const existingNames = new Set(existing.map(q => q.name.toLowerCase()));
        const additions: ProgramQuota[] = defaults
            .filter(d => !existingNames.has(d.name.toLowerCase()))
            .map(d => ({ id: Math.random().toString(36).slice(2, 10), ...d }));
        if (additions.length === 0) return;
        setEditingDraft({ ...editingDraft, programQuotas: [...existing, ...additions] });
    };

    const addQuotaRow = () => {
        if (!editingDraft || !quotaName.trim()) return;
        const newItem: ProgramQuota = {
            id: Math.random().toString(36).slice(2, 10),
            name: quotaName.trim(),
            annualLessons: Math.max(1, Math.min(365, Math.floor(Number(quotaLessons) || 42)))
        };
        setEditingDraft({
            ...editingDraft,
            programQuotas: [...(editingDraft.programQuotas || []), newItem]
        });
        setQuotaName('');
    };

    const updateQuotaRow = (id: string, patch: Partial<ProgramQuota>) => {
        if (!editingDraft) return;
        setEditingDraft({
            ...editingDraft,
            programQuotas: (editingDraft.programQuotas || []).map(q => q.id === id ? { ...q, ...patch } : q)
        });
    };

    const removeQuotaRow = (id: string) => {
        if (!editingDraft) return;
        setEditingDraft({
            ...editingDraft,
            programQuotas: (editingDraft.programQuotas || []).filter(q => q.id !== id)
        });
    };

    const toggleExpand = (id: string) => {
        setExpandedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const copyText = async (text: string, key: string) => {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
            } else {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            setCopiedKey(key);
            window.setTimeout(() => setCopiedKey(k => (k === key ? null : k)), 2000);
            onShowToast?.(t.copied, 'success');
        } catch {
            // Silent fallback if clipboard is blocked
        }
    };

    const addRecurringRule = (preset?: Omit<RecurringBlackout, 'id'>) => {
        if (!editingDraft) return;
        const rule: RecurringBlackout = preset
            ? { id: Math.random().toString(36).slice(2, 10), ...preset }
            : {
                id: Math.random().toString(36).slice(2, 10),
                label: recLabel.trim() || 'No Lessons',
                startMonth: recStartM,
                startDay: recStartD,
                endMonth: recEndM,
                endDay: recEndD
            };
        setEditingDraft({
            ...editingDraft,
            recurringBlackouts: [...(editingDraft.recurringBlackouts || []), rule]
        });
        if (!preset) setRecLabel('');
    };

    const removeRecurringRule = (id: string) => {
        if (!editingDraft) return;
        setEditingDraft({
            ...editingDraft,
            recurringBlackouts: (editingDraft.recurringBlackouts || []).filter(r => r.id !== id)
        });
    };

    const addOneOffRule = () => {
        if (!editingDraft || !oneStart) return;
        const endDate = oneEnd && oneEnd >= oneStart ? oneEnd : oneStart;
        const rule: OneOffBlackout = {
            id: Math.random().toString(36).slice(2, 10),
            label: oneLabel.trim() || 'No Lessons',
            startDate: oneStart,
            endDate
        };
        setEditingDraft({
            ...editingDraft,
            oneOffBlackouts: [...(editingDraft.oneOffBlackouts || []), rule]
        });
        setOneLabel('');
    };

    const removeOneOffRule = (id: string) => {
        if (!editingDraft) return;
        setEditingDraft({
            ...editingDraft,
            oneOffBlackouts: (editingDraft.oneOffBlackouts || []).filter(r => r.id !== id)
        });
    };

    const toggleClassAssignment = (classId: string) => {
        setAssignedIds(prev =>
            prev.includes(classId) ? prev.filter(id => id !== classId) : [...prev, classId]
        );
    };

    const handleSaveDraft = (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingDraft || !editingDraft.name.trim()) return;
        onUpsertClient(Logic.sanitizeClientProfile(editingDraft), assignedIds);
        setEditingDraft(null);
        onShowToast?.(t.client_saved_toast, 'success');
    };

    const handleCombinedPdf = async (appts: Appointment[], client?: ClientProfile) => {
        if (appts.length === 0) return;
        if (onOpenPdfExport) {
            onOpenPdfExport(appts, client);
            return;
        }
        const res = await Logic.generateGroupPDF(appts, effectiveHolidays, academicYearStart, { client, lang });
        if (!res) onShowToast?.(t.export_empty_error, 'error');
    };

    const handleCombinedICal = (appts: Appointment[]) => {
        if (appts.length === 0) return;
        const res = Logic.generateICal(appts, effectiveHolidays, academicYearStart, false);
        if (!res) onShowToast?.(t.export_empty_error, 'error');
    };

    const handleCombinedLine = (client: ClientProfile, appts: Appointment[]) => {
        if (appts.length === 0) return;
        const parts: string[] = [];
        parts.push(`=== ${client.name} (${Logic.formatAcademicYear(academicYearStart)}) ===`);
        if (client.exportNote) parts.push(client.exportNote);
        parts.push('');
        appts.forEach(a => {
            parts.push(Logic.generateBilingualLineText(a, effectiveHolidays, academicYearStart, messageTemplate));
            parts.push('---');
        });
        if (client.exportFooter) {
            parts.push(client.exportFooter);
        }
        copyText(parts.join('\n').trim(), `client-line-${client.id}`);
    };

    const clientStats = useMemo(() => {
        return clients.map(client => {
            const assigned = appointments
                .filter(a => a.clientId === client.id)
                .sort((a, b) => (a.title || '').localeCompare(b.title || ''));
            const perClass = assigned.map(appt => {
                const count = Logic.getAnnualLessonDates(appt, effectiveHolidays, academicYearStart).length;
                return { appt, count, met: count >= appt.targetLessons };
            });
            const underCount = perClass.filter(x => !x.met).length;
            const blackoutDays = Object.keys(Logic.getClientBlackoutMap(client, academicYearStart)).length;
            return { client, assigned, perClass, underCount, blackoutDays };
        });
    }, [clients, appointments, effectiveHolidays, academicYearStart]);

    const unassignedClasses = useMemo(
        () => appointments.filter(a => !a.clientId || !clients.some(c => c.id === a.clientId)),
        [appointments, clients]
    );

    const sortedClients = [...clientStats].sort((a, b) => {
        if (a.client.type !== b.client.type) return a.client.type === 'in_house' ? -1 : 1;
        return a.client.name.localeCompare(b.client.name);
    });

    const clientNameMap = useMemo(() => {
        const m = new Map<string, string>();
        clients.forEach(c => m.set(c.id, c.name));
        return m;
    }, [clients]);

    return (
        <div className="space-y-5">
            {/* Header Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-[#ADB9C9] rounded-xl p-4 shadow-sm">
                <div>
                    <h3 className="text-base sm:text-lg font-bold text-[#374355] flex items-center gap-2">
                        <Building2 size={18} className="text-[#0081D5]" /> {t.clients_title}
                    </h3>
                    <p className="text-xs text-[#53657D] mt-0.5 leading-relaxed">{t.clients_subtitle}</p>
                </div>
                <button
                    type="button"
                    onClick={openNewClient}
                    className="px-4 py-2 bg-[#0081D5] hover:bg-[#0071bb] text-white rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm whitespace-nowrap"
                >
                    <Plus size={16} /> {t.add_client_btn}
                </button>
            </div>

            {/* Client Add/Edit Form */}
            {editingDraft && (
                <form
                    onSubmit={handleSaveDraft}
                    className="bg-white border-2 border-[#0081D5]/40 rounded-xl shadow-md p-4 sm:p-5 space-y-4"
                >
                    <div className="flex items-center justify-between pb-2 border-b border-[#EBEFF3]">
                        <h4 className="font-bold text-[#374355] text-sm sm:text-base">
                            {clients.some(c => c.id === editingDraft.id) ? t.edit_client_title : t.add_client_btn}
                        </h4>
                        <button type="button" onClick={() => setEditingDraft(null)} className="text-[#8393A7] hover:text-[#374355]">
                            <X size={18} />
                        </button>
                    </div>

                    {/* Basic info */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="md:col-span-2 space-y-1">
                            <label className="block text-xs font-bold text-[#374355]">{t.client_name_label}</label>
                            <input
                                type="text"
                                required
                                value={editingDraft.name}
                                onChange={(e) => setEditingDraft({ ...editingDraft, name: e.target.value })}
                                placeholder={t.client_name_placeholder}
                                className="w-full px-3 py-2 text-sm border border-[#ADB9C9] rounded-lg focus:ring-2 focus:ring-[#0081D5] outline-none"
                            />
                        </div>
                        <div className="space-y-1">
                            <label className="block text-xs font-bold text-[#374355]">{t.client_type_label}</label>
                            <div className="grid grid-cols-2 gap-1.5 bg-[#EBEFF3] p-1 rounded-lg">
                                {(['dispatch', 'in_house'] as ClientType[]).map(type => (
                                    <button
                                        key={type}
                                        type="button"
                                        onClick={() => setEditingDraft({ ...editingDraft, type })}
                                        className={`py-1.5 px-2 rounded-md text-xs font-bold transition-colors flex items-center justify-center gap-1 ${editingDraft.type === type ? (type === 'in_house' ? 'bg-[#0081D5] text-white shadow-sm' : 'bg-[#00897B] text-white shadow-sm') : 'text-[#53657D]'}`}
                                    >
                                        {type === 'in_house' ? <Home size={12} /> : <Building2 size={12} />}
                                        {type === 'in_house' ? t.client_type_in_house : t.client_type_dispatch}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Location, Color, Export Language */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                            <label className="block text-xs font-bold text-[#374355]">{t.client_default_location}</label>
                            <div className="flex gap-1.5">
                                <input
                                    type="text"
                                    value={editingDraft.defaultLocation || ''}
                                    onChange={(e) => setEditingDraft({ ...editingDraft, defaultLocation: e.target.value })}
                                    placeholder={t.client_default_location_placeholder}
                                    className="flex-1 min-w-0 px-3 py-1.5 text-sm border border-[#ADB9C9] rounded-lg focus:ring-2 focus:ring-[#0081D5] outline-none"
                                />
                                <a
                                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((editingDraft.defaultLocation || editingDraft.name || 'Japan').trim())}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={t.maps_lookup_title}
                                    className="px-2 border border-[#ADB9C9] rounded-lg bg-[#EBEFF3]/60 hover:bg-[#0081D5]/10 hover:border-[#0081D5] text-[#53657D] hover:text-[#0081D5] flex items-center gap-1 text-[11px] font-bold whitespace-nowrap transition-colors"
                                >
                                    <MapPin size={12} />
                                    <span>{t.maps_lookup_btn}</span>
                                    <ExternalLink size={9} />
                                </a>
                            </div>
                        </div>
                        <div className="space-y-1">
                            <label className="block text-xs font-bold text-[#374355]">{t.client_default_color}</label>
                            <select
                                value={editingDraft.defaultColor || ''}
                                onChange={(e) => setEditingDraft({ ...editingDraft, defaultColor: e.target.value || undefined })}
                                className="w-full px-3 py-1.5 text-sm border border-[#ADB9C9] rounded-lg bg-white"
                            >
                                <option value="">{t.auto_color}</option>
                                {CONSTANTS.COLORS.map(c => (
                                    <option key={c.name} value={c.name}>{c.name}</option>
                                ))}
                            </select>
                        </div>
                        <div className="space-y-1">
                            <label className="block text-xs font-bold text-[#374355]">{t.client_export_lang}</label>
                            <select
                                value={editingDraft.language || 'ja'}
                                onChange={(e) => setEditingDraft({ ...editingDraft, language: e.target.value as Language })}
                                className="w-full px-3 py-1.5 text-sm border border-[#ADB9C9] rounded-lg bg-white"
                            >
                                <option value="ja">日本語 (JP)</option>
                                <option value="en">English (EN)</option>
                            </select>
                        </div>
                    </div>

                    {/* Calendar & Export Defaults */}
                    <div className="bg-[#0081D5]/[0.04] border border-[#0081D5]/20 rounded-xl p-3 space-y-2.5">
                        <div className="text-xs font-bold text-[#0081D5]">{t.client_branding_title}</div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <label className="block text-xs font-bold text-[#374355]">{t.client_calendar_prefix_label}</label>
                                <input
                                    type="text"
                                    value={editingDraft.calendarPrefix || ''}
                                    onChange={(e) => setEditingDraft({ ...editingDraft, calendarPrefix: e.target.value })}
                                    placeholder={t.client_calendar_prefix_placeholder}
                                    className="w-full px-3 py-1.5 text-sm bg-white border border-[#ADB9C9] rounded-lg focus:ring-2 focus:ring-[#0081D5] outline-none"
                                />
                            </div>
                            <div className="space-y-1">
                                <label className="block text-xs font-bold text-[#374355]">{t.client_export_note_label}</label>
                                <input
                                    type="text"
                                    value={editingDraft.exportNote || ''}
                                    onChange={(e) => setEditingDraft({ ...editingDraft, exportNote: e.target.value })}
                                    placeholder={t.client_export_note_placeholder}
                                    className="w-full px-3 py-1.5 text-sm bg-white border border-[#ADB9C9] rounded-lg focus:ring-2 focus:ring-[#0081D5] outline-none"
                                />
                            </div>
                        </div>
                        <div className="space-y-1">
                            <label className="block text-xs font-bold text-[#374355]">{t.client_export_footer_label}</label>
                            <textarea
                                rows={2}
                                value={editingDraft.exportFooter || ''}
                                onChange={(e) => setEditingDraft({ ...editingDraft, exportFooter: e.target.value })}
                                placeholder={t.client_export_footer_placeholder}
                                className="w-full px-3 py-1.5 text-sm bg-white border border-[#ADB9C9] rounded-lg focus:ring-2 focus:ring-[#0081D5] outline-none resize-none"
                            />
                        </div>
                    </div>

                    {/* Annual Lesson Quotas */}
                    <div className="bg-[#00897B]/[0.05] border border-[#00897B]/25 rounded-xl p-3 space-y-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                                <div className="text-xs font-bold text-[#00695C]">{t.client_quotas_title}</div>
                                <p className="text-[11px] text-[#53657D] mt-0.5">{t.client_quotas_hint}</p>
                            </div>
                            <button
                                type="button"
                                onClick={addStandardQuotas}
                                className="px-2.5 py-1 rounded bg-white border border-[#00897B]/35 text-[#00695C] text-[11px] font-bold hover:bg-[#00897B]/10 whitespace-nowrap"
                            >
                                {t.client_quotas_preset_ttt}
                            </button>
                        </div>

                        {(editingDraft.programQuotas || []).length > 0 && (
                            <div className="space-y-1.5">
                                {(editingDraft.programQuotas || []).map(q => (
                                    <div key={q.id} className="flex items-center gap-2 bg-white border border-[#00897B]/20 rounded-lg px-2.5 py-1.5">
                                        <input
                                            type="text"
                                            value={q.name}
                                            onChange={(e) => updateQuotaRow(q.id, { name: e.target.value })}
                                            className="flex-1 min-w-0 text-xs font-bold text-[#374355] border border-transparent hover:border-[#ADB9C9] focus:border-[#00897B] rounded px-1.5 py-0.5 outline-none"
                                        />
                                        <input
                                            type="number"
                                            min={1}
                                            max={365}
                                            value={q.annualLessons}
                                            onChange={(e) => updateQuotaRow(q.id, { annualLessons: Math.max(1, Math.min(365, parseInt(e.target.value, 10) || 1)) })}
                                            className="w-16 text-center text-xs font-bold border border-[#ADB9C9] rounded px-1 py-0.5"
                                        />
                                        <span className="text-[11px] text-[#53657D] whitespace-nowrap">{t.client_quota_lessons_suffix}</span>
                                        <button type="button" onClick={() => removeQuotaRow(q.id)} className="text-[#8393A7] hover:text-[#D1335B] p-0.5">
                                            <X size={14} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                            <input
                                type="text"
                                value={quotaName}
                                onChange={(e) => setQuotaName(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addQuotaRow(); } }}
                                placeholder={t.client_quota_name_placeholder}
                                className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs bg-white border border-[#ADB9C9] rounded-lg outline-none focus:ring-2 focus:ring-[#00897B]"
                            />
                            <input
                                type="number"
                                min={1}
                                max={365}
                                value={quotaLessons}
                                onChange={(e) => setQuotaLessons(Math.max(1, Math.min(365, parseInt(e.target.value, 10) || 1)))}
                                className="w-16 px-2 py-1.5 text-xs text-center font-bold bg-white border border-[#ADB9C9] rounded-lg"
                            />
                            <button
                                type="button"
                                onClick={addQuotaRow}
                                className="px-3 py-1.5 rounded-lg bg-[#00897B] text-white text-xs font-bold hover:bg-[#00796B] whitespace-nowrap"
                            >
                                {t.client_quota_add_btn}
                            </button>
                        </div>
                    </div>

                    {/* Holiday Rules */}
                    <div className="bg-[#EBEFF3]/60 border border-[#ADB9C9]/70 rounded-xl p-3 space-y-2">
                        <div className="text-xs font-bold text-[#374355]">{t.client_holiday_rules}</div>
                        <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#374355]">
                            <label className="flex items-center gap-1.5 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={editingDraft.skipNationalHolidays !== false}
                                    onChange={(e) => setEditingDraft({ ...editingDraft, skipNationalHolidays: e.target.checked })}
                                />
                                {t.client_skip_nat_holidays}
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={editingDraft.observeObon !== false}
                                    onChange={(e) => setEditingDraft({ ...editingDraft, observeObon: e.target.checked })}
                                />
                                {t.client_skip_obon}
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={Boolean(editingDraft.observeSummerVacation)}
                                    onChange={(e) => setEditingDraft({ ...editingDraft, observeSummerVacation: e.target.checked })}
                                />
                                {t.client_skip_summer}
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-[#4527A0]">
                                <input
                                    type="checkbox"
                                    checked={Boolean(editingDraft.skipFifthWeek)}
                                    onChange={(e) => setEditingDraft({ ...editingDraft, skipFifthWeek: e.target.checked })}
                                />
                                {t.client_skip_fifth_week}
                            </label>
                        </div>
                    </div>

                    {/* Yearly Recurring Blackout Rules */}
                    <div className="bg-[#5E35B1]/[0.04] border border-[#5E35B1]/25 rounded-xl p-3 space-y-2.5">
                        <div>
                            <div className="text-xs font-bold text-[#4527A0] flex items-center gap-1.5">
                                <CalendarOff size={14} /> {t.client_recurring_title}
                            </div>
                            <p className="text-[11px] text-[#53657D] mt-0.5">{t.client_recurring_hint}</p>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                            <button type="button" onClick={() => addRecurringRule({ label: 'August Break', startMonth: 8, startDay: 1, endMonth: 8, endDay: 31 })} className="px-2 py-1 rounded bg-white border border-[#5E35B1]/30 text-[#4527A0] text-[11px] font-bold hover:bg-[#5E35B1]/10">
                                {t.client_preset_august}
                            </button>
                            <button type="button" onClick={() => addRecurringRule({ label: 'Golden Week', startMonth: 4, startDay: 29, endMonth: 5, endDay: 5 })} className="px-2 py-1 rounded bg-white border border-[#5E35B1]/30 text-[#4527A0] text-[11px] font-bold hover:bg-[#5E35B1]/10">
                                {t.client_preset_gw}
                            </button>
                            <button type="button" onClick={() => addRecurringRule({ label: 'Winter Break', startMonth: 12, startDay: 20, endMonth: 1, endDay: 10 })} className="px-2 py-1 rounded bg-white border border-[#5E35B1]/30 text-[#4527A0] text-[11px] font-bold hover:bg-[#5E35B1]/10">
                                {t.client_preset_winter}
                            </button>
                            <button type="button" onClick={() => addRecurringRule({ label: 'Spring Break', startMonth: 3, startDay: 20, endMonth: 3, endDay: 31 })} className="px-2 py-1 rounded bg-white border border-[#5E35B1]/30 text-[#4527A0] text-[11px] font-bold hover:bg-[#5E35B1]/10">
                                {t.client_preset_spring}
                            </button>
                        </div>

                        {/* Existing recurring rules */}
                        {(editingDraft.recurringBlackouts || []).length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                                {editingDraft.recurringBlackouts.map(rule => (
                                    <span key={rule.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#5E35B1] text-white text-xs font-bold">
                                        {rule.label} ({Logic.formatRecurringBlackoutRange(rule)})
                                        <button type="button" onClick={() => removeRecurringRule(rule.id)} className="hover:text-white/70">
                                            <X size={12} />
                                        </button>
                                    </span>
                                ))}
                            </div>
                        )}

                        {/* Custom recurring rule row */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <input
                                type="text"
                                value={recLabel}
                                onChange={(e) => setRecLabel(e.target.value)}
                                placeholder={t.client_period_label_placeholder}
                                className="flex-1 min-w-[140px] px-2.5 py-1 text-xs border border-[#ADB9C9] rounded bg-white"
                            />
                            <MiniCalendarDatePicker
                                mode="recurring-range"
                                startMonth={recStartM}
                                startDay={recStartD}
                                endMonth={recEndM}
                                endDay={recEndD}
                                academicYearStart={academicYearStart}
                                lang={lang}
                                compact
                                onChange={(sm, sd, em, ed) => {
                                    setRecStartM(sm);
                                    setRecStartD(sd);
                                    setRecEndM(em);
                                    setRecEndD(ed);
                                }}
                            />
                            <button
                                type="button"
                                onClick={() => addRecurringRule()}
                                className="px-2.5 py-1 bg-[#5E35B1] text-white rounded text-xs font-bold hover:bg-[#4527A0]"
                            >
                                {t.client_add_period_btn}
                            </button>
                        </div>
                    </div>

                    {/* One-Off Dates (Optional) */}
                    <div className="bg-[#EBEFF3]/40 border border-[#ADB9C9] rounded-xl p-3 space-y-2">
                        <div className="text-xs font-bold text-[#374355]">{t.client_oneoff_title}</div>
                        {(editingDraft.oneOffBlackouts || []).length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                                {editingDraft.oneOffBlackouts!.map(b => (
                                    <span key={b.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#374355] text-white text-xs font-bold">
                                        {b.label} ({b.startDate === b.endDate ? b.startDate : `${b.startDate} – ${b.endDate}`})
                                        <button type="button" onClick={() => removeOneOffRule(b.id)} className="hover:text-white/70">
                                            <X size={12} />
                                        </button>
                                    </span>
                                ))}
                            </div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5">
                            <input
                                type="text"
                                value={oneLabel}
                                onChange={(e) => setOneLabel(e.target.value)}
                                placeholder={t.client_period_label_placeholder}
                                className="flex-1 min-w-[140px] px-2.5 py-1 text-xs border border-[#ADB9C9] rounded bg-white"
                            />
                            <MiniCalendarDatePicker
                                mode="range"
                                startDate={oneStart}
                                endDate={oneEnd}
                                academicYearStart={academicYearStart}
                                minDate={`${academicYearStart}-04-01`}
                                maxDate={`${academicYearStart + 1}-03-31`}
                                lang={lang}
                                compact
                                onChange={(start, end) => {
                                    setOneStart(start);
                                    setOneEnd(end);
                                }}
                            />
                            <button type="button" onClick={addOneOffRule} className="px-2.5 py-1 bg-[#374355] text-white rounded text-xs font-bold hover:bg-[#2a3342]">
                                {t.client_add_period_btn}
                            </button>
                        </div>
                    </div>

                    {/* Assign Existing Classes Checklist */}
                    {appointments.length > 0 && (
                        <div className="space-y-1.5">
                            <div className="text-xs font-bold text-[#374355]">{t.client_assign_classes_title}</div>
                            <p className="text-[11px] text-[#8393A7]">{t.client_assign_classes_hint}</p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto p-2 bg-[#EBEFF3]/40 border border-[#ADB9C9] rounded-lg">
                                {[...appointments].sort((a, b) => (a.title || '').localeCompare(b.title || '')).map(appt => {
                                    const checked = assignedIds.includes(appt.id);
                                    const otherClient = appt.clientId && appt.clientId !== editingDraft.id ? clientNameMap.get(appt.clientId) : null;
                                    return (
                                        <label
                                            key={appt.id}
                                            className={`flex items-start gap-2 px-2.5 py-1.5 rounded-md border text-xs cursor-pointer transition-colors ${checked ? 'bg-[#0081D5]/10 border-[#0081D5] text-[#0081D5] font-bold' : 'bg-white border-[#ADB9C9]/70 text-[#374355] hover:bg-[#EBEFF3]/60'}`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => toggleClassAssignment(appt.id)}
                                                className="mt-0.5"
                                            />
                                            <div className="min-w-0">
                                                <div className="truncate">{appt.title || t.new_lesson}</div>
                                                <div className="text-[10px] font-normal text-[#8393A7] truncate">
                                                    {appt.location || t.no_location}
                                                    {otherClient ? ` • ${otherClient}` : ''}
                                                </div>
                                            </div>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2 border-t border-[#EBEFF3]">
                        <button type="button" onClick={() => setEditingDraft(null)} className="px-4 py-2 text-xs font-bold text-[#53657D] hover:bg-[#EBEFF3] rounded-lg">
                            {t.cancel_btn}
                        </button>
                        <button type="submit" className="px-5 py-2 text-xs font-bold bg-[#0081D5] hover:bg-[#0071bb] text-white rounded-lg shadow-sm">
                            {t.save}
                        </button>
                    </div>
                </form>
            )}

            {/* Empty State */}
            {sortedClients.length === 0 && !editingDraft && (
                <div className="bg-white border border-dashed border-[#ADB9C9] rounded-xl p-8 text-center space-y-2">
                    <Building2 size={32} className="mx-auto text-[#ADB9C9]" />
                    <div className="font-bold text-[#374355]">{t.client_no_clients_yet}</div>
                    <p className="text-xs text-[#8393A7] max-w-md mx-auto leading-relaxed">{t.client_no_clients_desc}</p>
                </div>
            )}

            {/* Client Cards */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {sortedClients.map(({ client, assigned, perClass, underCount, blackoutDays }) => {
                    const isExpanded = expandedIds.has(client.id);
                    const colorHex = client.defaultColor
                        ? CONSTANTS.COLORS.find(c => c.name === client.defaultColor)?.hex
                        : undefined;
                    const isReady = assigned.length > 0 && underCount === 0;
                    const lineCopied = copiedKey === `client-line-${client.id}`;

                    return (
                        <div key={client.id} className="bg-white border border-[#ADB9C9] rounded-xl shadow-sm overflow-hidden flex flex-col">
                            <div className="p-4 space-y-3 flex-1">
                                {/* Top row */}
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0 space-y-1">
                                        <div className="flex items-center flex-wrap gap-2">
                                            {colorHex && <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: colorHex }} />}
                                            <h4 className="font-bold text-[#374355] text-base truncate">{client.name}</h4>
                                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${client.type === 'in_house' ? 'bg-[#0081D5]/10 text-[#0081D5]' : 'bg-[#00897B]/10 text-[#00897B]'}`}>
                                                {client.type === 'in_house' ? t.client_type_in_house : t.client_type_dispatch}
                                            </span>
                                            {assigned.length > 0 && (
                                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 ${isReady ? 'bg-[#03BD5B]/15 text-[#028741]' : 'bg-[#D1335B]/10 text-[#D1335B]'}`}>
                                                    {isReady ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
                                                    {isReady ? t.client_ready_badge : `${underCount} ${t.client_under_badge}`}
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-xs text-[#8393A7] flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                            <span>{assigned.length} {t.classes_count.toLowerCase()}</span>
                                            {client.defaultLocation && <span>• {client.defaultLocation}</span>}
                                            {blackoutDays > 0 && <span className="text-[#5E35B1] font-medium">• {blackoutDays} {t.client_blackout_days_count}</span>}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 flex-shrink-0">
                                        <button type="button" onClick={() => openEditClient(client)} title={t.edit_client_title} className="p-1.5 rounded-lg text-[#53657D] hover:bg-[#EBEFF3] hover:text-[#0081D5]">
                                            <Pencil size={15} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onDeleteClient(client.id);
                                                onShowToast?.(t.client_deleted_toast, 'success');
                                            }}
                                            title={t.delete}
                                            className="p-1.5 rounded-lg text-[#53657D] hover:bg-[#D1335B]/10 hover:text-[#D1335B]"
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                </div>

                                {/* Quotas, Branding & Blackout Rule Chips */}
                                {((client.programQuotas || []).length > 0 || client.calendarPrefix || client.skipFifthWeek || (client.recurringBlackouts || []).length > 0 || (client.oneOffBlackouts || []).length > 0 || client.skipNationalHolidays === false || client.observeObon === false || client.observeSummerVacation) && (
                                    <div className="flex flex-wrap gap-1.5">
                                        {client.calendarPrefix && (
                                            <span className="px-2 py-0.5 rounded bg-[#0081D5]/10 text-[#0081D5] text-[10px] font-bold">
                                                .ics: {client.calendarPrefix}
                                            </span>
                                        )}
                                        {client.skipFifthWeek && (
                                            <span className="px-2 py-0.5 rounded bg-[#4527A0]/10 text-[#4527A0] text-[10px] font-bold">
                                                {t.skip_fifth_badge}
                                            </span>
                                        )}
                                        {(client.programQuotas || []).map(q => (
                                            <span key={q.id} className="px-2 py-0.5 rounded bg-[#00897B]/10 text-[#00695C] text-[10px] font-bold">
                                                {q.name}: {q.annualLessons}
                                            </span>
                                        ))}
                                        {client.observeSummerVacation && (
                                            <span className="px-2 py-0.5 rounded bg-[#FF9947]/15 text-[#B45309] text-[10px] font-bold">
                                                Summer Break (7/20–8/31)
                                            </span>
                                        )}
                                        {client.skipNationalHolidays === false && (
                                            <span className="px-2 py-0.5 rounded bg-[#EBEFF3] text-[#53657D] text-[10px] font-bold">
                                                Teaches on Holidays
                                            </span>
                                        )}
                                        {client.observeObon === false && (
                                            <span className="px-2 py-0.5 rounded bg-[#EBEFF3] text-[#53657D] text-[10px] font-bold">
                                                Teaches on Obon
                                            </span>
                                        )}
                                        {(client.recurringBlackouts || []).map(r => (
                                            <span key={r.id} className="px-2 py-0.5 rounded bg-[#5E35B1]/10 text-[#4527A0] text-[10px] font-bold">
                                                {r.label} ({Logic.formatRecurringBlackoutRange(r)})
                                            </span>
                                        ))}
                                        {(client.oneOffBlackouts || []).map(b => (
                                            <span key={b.id} className="px-2 py-0.5 rounded bg-[#374355]/10 text-[#374355] text-[10px] font-bold">
                                                {b.label} ({b.startDate.slice(5)}{b.endDate !== b.startDate ? `–${b.endDate.slice(5)}` : ''})
                                            </span>
                                        ))}
                                        {client.googleCalendarName && (
                                            <span className="px-2 py-0.5 rounded bg-[#0F9D58]/10 text-[#0F9D58] text-[10px] font-bold">
                                                {t.gcal_saved_label}: {client.googleCalendarName}
                                            </span>
                                        )}
                                    </div>
                                )}

                                {/* Combined Client Export Buttons */}
                                <div className="pt-2 border-t border-[#EBEFF3] space-y-2">
                                    <div className="text-[10px] font-bold uppercase tracking-wide text-[#8393A7]">
                                        {t.client_export_combined}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        <button
                                            type="button"
                                            disabled={assigned.length === 0}
                                            onClick={() => handleCombinedPdf(assigned, client)}
                                            className="px-2.5 py-1.5 rounded-lg bg-[#0081D5]/10 hover:bg-[#0081D5]/20 text-[#0081D5] text-xs font-bold flex items-center gap-1 disabled:opacity-40"
                                        >
                                            <FileText size={13} /> {t.client_combined_pdf}
                                        </button>
                                        <button
                                            type="button"
                                            disabled={assigned.length === 0}
                                            onClick={() => handleCombinedICal(assigned)}
                                            className="px-2.5 py-1.5 rounded-lg bg-[#0F9D58]/10 hover:bg-[#0F9D58]/20 text-[#0F9D58] text-xs font-bold flex items-center gap-1 disabled:opacity-40"
                                        >
                                            <Calendar size={13} /> {t.client_combined_ical}
                                        </button>
                                        <button
                                            type="button"
                                            disabled={assigned.length === 0}
                                            onClick={() => handleCombinedLine(client, assigned)}
                                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 disabled:opacity-40 ${lineCopied ? 'bg-[#03BD5B]/20 text-[#028741]' : 'bg-[#EBEFF3] hover:bg-[#C9D3DF] text-[#374355]'}`}
                                        >
                                            {lineCopied ? <Check size={13} /> : <Share2 size={13} />}
                                            {lineCopied ? t.copied : t.client_combined_line}
                                        </button>
                                        {onBulkUpdateAppointments && (() => {
                                            const fillable = assigned
                                                .map(a => ({
                                                    appt: a,
                                                    info: Logic.getFifthWeekFillCandidates(a, effectiveHolidays, academicYearStart, appointments)
                                                }))
                                                .filter(x => x.info.shortfall > 0 && x.info.candidates.some(c => c.conflicts.length === 0));
                                            if (fillable.length === 0) return null;
                                            return (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const updates: Appointment[] = [];
                                                        let addedTotal = 0;
                                                        fillable.forEach(({ appt }) => {
                                                            const res = Logic.applyFifthWeekAutoFill(appt, effectiveHolidays, academicYearStart, appointments);
                                                            if (res.addedDates.length > 0) {
                                                                updates.push(res.updated);
                                                                addedTotal += res.addedDates.length;
                                                            }
                                                        });
                                                        if (updates.length > 0) {
                                                            onBulkUpdateAppointments(updates);
                                                            onShowToast?.(`${addedTotal} ${t.fifth_fill_toast}`, 'success');
                                                        }
                                                    }}
                                                    className="px-2.5 py-1.5 rounded-lg bg-[#FF9947]/15 hover:bg-[#FF9947]/25 text-[#B45309] text-xs font-bold flex items-center gap-1"
                                                >
                                                    <Calendar size={13} /> {t.fifth_fill_client_btn} ({fillable.length})
                                                </button>
                                            );
                                        })()}
                                    </div>
                                </div>

                                {/* Expandable Individual Class Exports */}
                                <div className="pt-1">
                                    <button
                                        type="button"
                                        onClick={() => toggleExpand(client.id)}
                                        className="text-xs font-bold text-[#53657D] hover:text-[#374355] flex items-center gap-1"
                                    >
                                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                        {t.client_export_per_class} ({assigned.length})
                                    </button>
                                    {isExpanded && (
                                        <div className="mt-2 space-y-1.5">
                                            {perClass.length === 0 && (
                                                <div className="text-xs text-[#8393A7] italic py-1">{t.client_no_classes_assigned}</div>
                                            )}
                                            {perClass.map(({ appt, count, met }) => {
                                                const rowLineKey = `class-line-${appt.id}`;
                                                const rowCopied = copiedKey === rowLineKey;
                                                return (
                                                    <div key={appt.id} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#EBEFF3]/60 text-xs">
                                                        <div className="min-w-0 flex items-center gap-2">
                                                            <span className="font-bold text-[#374355] truncate">{appt.title || t.new_lesson}</span>
                                                            <span className={`font-mono font-bold text-[11px] ${met ? 'text-[#028741]' : 'text-[#D1335B]'}`}>
                                                                {count}/{appt.targetLessons}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-1 flex-shrink-0">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    if (onOpenPdfExport) onOpenPdfExport([appt], client);
                                                                    else Logic.generateGroupPDF([appt], effectiveHolidays, academicYearStart, { client, lang });
                                                                }}
                                                                className="px-2 py-1 rounded bg-white border border-[#ADB9C9] text-[#0081D5] font-bold hover:bg-[#0081D5]/10"
                                                                title="PDF"
                                                            >
                                                                PDF
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => Logic.generateICal([appt], effectiveHolidays, academicYearStart, false)}
                                                                className="px-2 py-1 rounded bg-white border border-[#ADB9C9] text-[#0F9D58] font-bold hover:bg-[#0F9D58]/10"
                                                                title=".ics"
                                                            >
                                                                .ics
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => copyText(Logic.generateBilingualLineText(appt, effectiveHolidays, academicYearStart, messageTemplate), rowLineKey)}
                                                                className={`px-2 py-1 rounded border font-bold ${rowCopied ? 'bg-[#03BD5B]/20 border-[#03BD5B] text-[#028741]' : 'bg-white border-[#ADB9C9] text-[#374355] hover:bg-[#EBEFF3]'}`}
                                                            >
                                                                {rowCopied ? t.copied : 'LINE'}
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Unassigned classes reminder */}
            {unassignedClasses.length > 0 && clients.length > 0 && (
                <div className="bg-white border border-[#ADB9C9] rounded-xl p-3.5 text-xs text-[#53657D] flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#374355]">{t.client_unassigned_label} ({unassignedClasses.length}):</span>
                    {unassignedClasses.slice(0, 8).map(a => (
                        <span key={a.id} className="px-2 py-0.5 rounded bg-[#EBEFF3] text-[#374355]">
                            {a.title || t.new_lesson}
                        </span>
                    ))}
                    {unassignedClasses.length > 8 && <span>+{unassignedClasses.length - 8}</span>}
                </div>
            )}
        </div>
    );
};
