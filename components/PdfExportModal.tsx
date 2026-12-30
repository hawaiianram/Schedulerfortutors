import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Appointment, ClientProfile, Language, PersonalHolidays } from '../types';
import { CONSTANTS } from '../constants';
import { Logic } from '../utils/helpers';
import {
    PdfExportOptions,
    PdfLanguageMode,
    PdfLayoutMode,
    PdfOrientation,
    downloadA4Pdf,
    generateDefaultClassCodes,
    renderPdfCanvases,
    suggestPdfDefaults
} from '../utils/pdfExport';
import {
    X,
    Download,
    Loader2,
    FileText,
    Users,
    Building2,
    User as UserIcon,
    ChevronDown,
    ChevronUp,
    Search,
    Eye,
    Check
} from 'lucide-react';

interface Props {
    initialAppts: Appointment[];
    allAppointments: Appointment[];
    clients: ClientProfile[];
    effectiveHolidays: PersonalHolidays;
    academicYearStart: number;
    hintClient?: ClientProfile;
    onShowToast?: (msg: string, type?: 'success' | 'error') => void;
    onClose: () => void;
    lang: Language;
}

export const PdfExportModal: React.FC<Props> = ({
    initialAppts,
    allAppointments,
    clients,
    effectiveHolidays,
    academicYearStart,
    hintClient,
    onShowToast,
    onClose,
    lang
}) => {
    const isJa = lang === 'ja';
    const yearLabel = Logic.formatAcademicYear(academicYearStart);

    // Ensure any unsaved appointment currently edited in AppointmentModal is selectable too
    const poolAppointments = useMemo(() => {
        const byId = new Map<string, Appointment>();
        allAppointments.forEach(a => byId.set(a.id, a));
        initialAppts.forEach(a => byId.set(a.id, a));
        return Array.from(byId.values());
    }, [allAppointments, initialAppts]);

    const defaults = useMemo(
        () => suggestPdfDefaults(initialAppts, clients, lang, hintClient),
        // Only compute once on mount
        // eslint-disable-next-line react-hooks/exhaustive-deps
        []
    );

    const [selectedIds, setSelectedIds] = useState<string[]>(() => initialAppts.map(a => a.id));
    const [layout, setLayout] = useState<PdfLayoutMode>(defaults.layout);
    const [orientation, setOrientation] = useState<PdfOrientation>(defaults.orientation);
    const [language, setLanguage] = useState<PdfLanguageMode>(defaults.language);
    const [title, setTitle] = useState<string>(defaults.title || '');
    const [subtitle, setSubtitle] = useState<string>(defaults.subtitle || '');
    const [location, setLocation] = useState<string>(defaults.location || '');
    const [noteText, setNoteText] = useState<string>(defaults.noteText || '');
    const [includeBackPage, setIncludeBackPage] = useState<boolean>(defaults.includeBackPage);
    const [showMonthlyTable, setShowMonthlyTable] = useState<boolean>(defaults.showMonthlyTable);
    const [showHolidays, setShowHolidays] = useState<boolean>(defaults.showHolidays);
    const [showPolicy, setShowPolicy] = useState<boolean>(defaults.showPolicy);
    const [showDateList, setShowDateList] = useState<boolean>(defaults.showDateList);
    const [showTimesInCells, setShowTimesInCells] = useState<boolean>(defaults.showTimesInCells);
    const [hideStudentNames, setHideStudentNames] = useState<boolean>(defaults.hideStudentNames);
    const [includeMemoArea, setIncludeMemoArea] = useState<boolean>(defaults.includeMemoArea ?? true);
    const [classCodes, setClassCodes] = useState<Record<string, string>>(
        () => generateDefaultClassCodes(poolAppointments)
    );

    // Picker UX for combining sibling / multi-class bundles
    const [showPicker, setShowPicker] = useState<boolean>(false);
    const [pickerSearch, setPickerSearch] = useState<string>('');
    const [pickerClientFilter, setPickerClientFilter] = useState<string>('all');

    // Preview state
    const [previewUrls, setPreviewUrls] = useState<string[]>([]);
    const [activePreviewIdx, setActivePreviewIdx] = useState<number>(0);
    const [isRenderingPreview, setIsRenderingPreview] = useState<boolean>(false);
    const [isDownloading, setIsDownloading] = useState<boolean>(false);
    const renderSeqRef = useRef<number>(0);

    const clientsById = useMemo(() => {
        const m = new Map<string, ClientProfile>();
        clients.forEach(c => m.set(c.id, c));
        return m;
    }, [clients]);

    const selectedAppts = useMemo(() => {
        const order = new Map<string, number>();
        selectedIds.forEach((id, i) => order.set(id, i));
        return poolAppointments
            .filter(a => order.has(a.id))
            .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    }, [poolAppointments, selectedIds]);

    const involvedClients = useMemo(() => {
        const ids = new Set<string>();
        if (hintClient?.id) ids.add(hintClient.id);
        selectedAppts.forEach(a => {
            if (a.clientId) ids.add(a.clientId);
        });
        return Array.from(ids).map(id => clientsById.get(id)).filter(Boolean) as ClientProfile[];
    }, [selectedAppts, clientsById, hintClient]);

    const primaryClient = involvedClients.length === 1 ? involvedClients[0] : (hintClient && selectedAppts.every(a => a.clientId === hintClient.id) ? hintClient : undefined);

    const accentColor = useMemo(() => {
        if (primaryClient?.defaultColor) {
            return CONSTANTS.COLORS.find(c => c.name === primaryClient.defaultColor)?.hex || '#0081D5';
        }
        if (selectedAppts.length === 1) return Logic.getApptColor(selectedAppts[0]).hex;
        return defaults.accentColor || '#0081D5';
    }, [primaryClient, selectedAppts, defaults.accentColor]);

    const effectiveOpts: PdfExportOptions = useMemo(() => ({
        title,
        subtitle,
        location,
        client: primaryClient,
        clients: involvedClients,
        layout: selectedAppts.length === 1 && layout === 'single' ? 'single' : layout,
        orientation,
        language,
        includeBackPage,
        showMonthlyTable,
        showHolidays,
        showPolicy,
        showDateList,
        showTimesInCells,
        hideStudentNames,
        includeMemoArea,
        classCodes,
        accentColor,
        noteText
    }), [
        title,
        subtitle,
        location,
        primaryClient,
        involvedClients,
        selectedAppts.length,
        layout,
        orientation,
        language,
        includeBackPage,
        showMonthlyTable,
        showHolidays,
        showPolicy,
        showDateList,
        showTimesInCells,
        hideStudentNames,
        includeMemoArea,
        classCodes,
        accentColor,
        noteText
    ]);

    // Debounced live preview rendering
    useEffect(() => {
        if (selectedAppts.length === 0) {
            setPreviewUrls([]);
            return;
        }
        const seq = ++renderSeqRef.current;
        setIsRenderingPreview(true);
        const timer = window.setTimeout(async () => {
            try {
                const canvases = await renderPdfCanvases(
                    selectedAppts,
                    effectiveHolidays,
                    academicYearStart,
                    effectiveOpts,
                    0.52
                );
                if (seq !== renderSeqRef.current) return;
                const urls = canvases.map(c => c.toDataURL('image/jpeg', 0.86));
                setPreviewUrls(urls);
                setActivePreviewIdx(prev => (prev >= urls.length ? 0 : prev));
            } catch {
                if (seq === renderSeqRef.current) setPreviewUrls([]);
            } finally {
                if (seq === renderSeqRef.current) setIsRenderingPreview(false);
            }
        }, 160);
        return () => window.clearTimeout(timer);
    }, [selectedAppts, effectiveHolidays, academicYearStart, effectiveOpts]);

    const toggleAppt = (id: string) => {
        setSelectedIds(prev => {
            const exists = prev.includes(id);
            const next = exists ? prev.filter(x => x !== id) : [...prev, id];
            if (next.length === 1) {
                setLayout('single');
            } else if (next.length >= 2 && layout === 'single') {
                setLayout('family');
            }
            return next;
        });
    };

    const handleSelectLayout = (next: PdfLayoutMode) => {
        setLayout(next);
        if (next === 'school') {
            setOrientation('landscape');
            setShowDateList(false);
        } else if (next === 'single') {
            setOrientation('portrait');
        } else if (next === 'family') {
            setOrientation(selectedAppts.length >= 3 ? 'landscape' : 'portrait');
        }
    };

    const handleDownload = async () => {
        if (selectedAppts.length === 0) return;
        setIsDownloading(true);
        try {
            const res = await downloadA4Pdf(
                selectedAppts,
                effectiveHolidays,
                academicYearStart,
                effectiveOpts
            );
            if (res) {
                onShowToast?.(
                    isJa
                        ? `PDFを保存しました (${res.pageCount}ページ)`
                        : `Saved PDF (${res.pageCount} page${res.pageCount === 1 ? '' : 's'} — ${res.filename})`,
                    'success'
                );
                onClose();
            } else {
                onShowToast?.(CONSTANTS.TRANSLATIONS[lang].export_empty_error, 'error');
            }
        } catch (err: any) {
            onShowToast?.(err?.message || 'PDF export failed.', 'error');
        } finally {
            setIsDownloading(false);
        }
    };

    const filteredPool = useMemo(() => {
        const q = pickerSearch.trim().toLowerCase();
        return poolAppointments.filter(a => {
            if (pickerClientFilter === '__in_house__') {
                const c = a.clientId ? clientsById.get(a.clientId) : undefined;
                if (c && c.type !== 'in_house') return false;
            } else if (pickerClientFilter !== 'all' && a.clientId !== pickerClientFilter) {
                return false;
            }
            if (!q) return true;
            const cName = a.clientId ? (clientsById.get(a.clientId)?.name || '') : '';
            return (
                (a.title || '').toLowerCase().includes(q) ||
                (a.location || '').toLowerCase().includes(q) ||
                cName.toLowerCase().includes(q) ||
                (a.roster || []).some(s => s.toLowerCase().includes(q))
            );
        });
    }, [poolAppointments, pickerSearch, pickerClientFilter, clientsById]);

    const hasAnyPolicy = involvedClients.some(c => Boolean(c.exportFooter?.trim()));

    return (
        <div className="fixed inset-0 bg-black/55 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl h-[92vh] max-h-[92vh] flex flex-col overflow-hidden border border-[#ADB9C9]">
                {/* Header */}
                <div className="px-5 py-3.5 bg-[#374355] text-white flex items-center justify-between flex-shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 rounded-xl bg-[#0081D5]/25">
                            <FileText size={20} />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-base sm:text-lg font-bold truncate">
                                {isJa ? 'A4 PDFスケジュール出力' : 'Export A4 PDF Schedule'}{' '}
                                <span className="text-white/70 font-normal">({yearLabel})</span>
                            </h2>
                            <p className="text-[11px] text-white/75 truncate">
                                {isJa
                                    ? '表面：年間12ヶ月カレンダー ／ 裏面：月別回数・祝日・詳細'
                                    : 'Front: 12-month A4 calendar · Back: monthly counts, holidays & details'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg hover:bg-white/10 text-white/80 hover:text-white"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Main Split Body */}
                <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
                    {/* Left Controls */}
                    <div className="w-full lg:w-[390px] xl:w-[420px] flex-shrink-0 overflow-y-auto border-b lg:border-b-0 lg:border-r border-[#C9D3DF] p-4 space-y-4 bg-[#F8FAFC]">
                        {/* Layout preset */}
                        <div className="space-y-1.5">
                            <label className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
                                {isJa ? 'レイアウト' : 'Layout'}
                            </label>
                            <div className="grid grid-cols-3 gap-1.5">
                                {([
                                    { id: 'single', label: isJa ? '個別' : 'Single', Icon: UserIcon },
                                    { id: 'family', label: isJa ? '兄弟・家族' : 'Siblings', Icon: Users },
                                    { id: 'school', label: isJa ? '学校・複数' : 'School', Icon: Building2 }
                                ] as const).map(({ id, label, Icon }) => (
                                    <button
                                        key={id}
                                        type="button"
                                        onClick={() => handleSelectLayout(id)}
                                        className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border text-xs font-bold transition-colors ${
                                            layout === id
                                                ? 'bg-[#0081D5] border-[#0081D5] text-white shadow-sm'
                                                : 'bg-white border-[#C9D3DF] text-[#374355] hover:bg-[#EBEFF3]'
                                        }`}
                                    >
                                        <Icon size={15} />
                                        <span>{label}</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Orientation & Language */}
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <label className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
                                    {isJa ? '用紙向き (A4)' : 'A4 Orientation'}
                                </label>
                                <div className="grid grid-cols-2 gap-1 bg-[#EBEFF3] p-0.5 rounded-lg">
                                    <button
                                        type="button"
                                        onClick={() => setOrientation('portrait')}
                                        className={`py-1.5 text-[11px] font-bold rounded-md transition-colors ${
                                            orientation === 'portrait' ? 'bg-white text-[#0081D5] shadow-sm' : 'text-[#53657D]'
                                        }`}
                                    >
                                        {isJa ? '縦' : 'Portrait'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setOrientation('landscape')}
                                        className={`py-1.5 text-[11px] font-bold rounded-md transition-colors ${
                                            orientation === 'landscape' ? 'bg-white text-[#0081D5] shadow-sm' : 'text-[#53657D]'
                                        }`}
                                    >
                                        {isJa ? '横' : 'Landscape'}
                                    </button>
                                </div>
                            </div>
                            <div className="space-y-1">
                                <label className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
                                    {isJa ? '表記言語' : 'Language'}
                                </label>
                                <div className="grid grid-cols-3 gap-0.5 bg-[#EBEFF3] p-0.5 rounded-lg">
                                    {([
                                        { id: 'bilingual', label: 'EN/JA' },
                                        { id: 'en', label: 'EN' },
                                        { id: 'ja', label: 'JA' }
                                    ] as const).map(opt => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setLanguage(opt.id)}
                                            className={`py-1.5 text-[11px] font-bold rounded-md transition-colors ${
                                                language === opt.id ? 'bg-white text-[#0081D5] shadow-sm' : 'text-[#53657D]'
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Title / Subtitle / Location */}
                        <div className="space-y-2">
                            <div>
                                <label className="text-[11px] font-bold text-[#64748B]">
                                    {isJa ? 'タイトル' : 'Title'}
                                </label>
                                <input
                                    type="text"
                                    value={title}
                                    onChange={e => setTitle(e.target.value)}
                                    placeholder={isJa ? '例: 田中家レッスンスケジュール' : 'e.g. Tanaka Family Schedule'}
                                    className="w-full mt-0.5 border border-[#ADB9C9] rounded-lg px-2.5 py-1.5 text-sm bg-white text-[#374355] font-medium"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className="text-[11px] font-bold text-[#64748B]">
                                        {isJa ? '場所' : 'Location'}
                                    </label>
                                    <input
                                        type="text"
                                        value={location}
                                        onChange={e => setLocation(e.target.value)}
                                        className="w-full mt-0.5 border border-[#ADB9C9] rounded-lg px-2.5 py-1 text-xs bg-white text-[#374355]"
                                    />
                                </div>
                                <div>
                                    <label className="text-[11px] font-bold text-[#64748B]">
                                        {isJa ? 'サブタイトル' : 'Subtitle'}
                                    </label>
                                    <input
                                        type="text"
                                        value={subtitle}
                                        onChange={e => setSubtitle(e.target.value)}
                                        className="w-full mt-0.5 border border-[#ADB9C9] rounded-lg px-2.5 py-1 text-xs bg-white text-[#374355]"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Included Classes & Sibling Bundle Picker */}
                        <div className="rounded-xl border border-[#C9D3DF] bg-white overflow-hidden">
                            <button
                                type="button"
                                onClick={() => setShowPicker(v => !v)}
                                className="w-full px-3 py-2 flex items-center justify-between text-xs font-bold text-[#374355] hover:bg-[#EBEFF3]/50"
                            >
                                <span>
                                    {isJa ? '含めるレッスン・兄弟追加' : 'Included Lessons / Add Siblings'}{' '}
                                    <span className="text-[#0081D5]">({selectedAppts.length})</span>
                                </span>
                                {showPicker ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                            </button>

                            {/* Editable badge codes for selected classes in multi-class mode */}
                            {selectedAppts.length > 0 && layout !== 'single' && !showPicker && (
                                <div className="px-3 pb-2.5 pt-0.5 space-y-1 max-h-36 overflow-y-auto border-t border-[#EBEFF3]">
                                    <div className="text-[10px] font-bold text-[#8393A7] pt-1">
                                        {isJa ? 'カレンダー内の短縮ラベル（編集可）' : 'Short calendar badges (editable)'}
                                    </div>
                                    {selectedAppts.map(a => (
                                        <div key={a.id} className="flex items-center gap-2 text-xs">
                                            <input
                                                type="text"
                                                maxLength={4}
                                                value={classCodes[a.id] ?? ''}
                                                onChange={e => setClassCodes(prev => ({ ...prev, [a.id]: e.target.value }))}
                                                className="w-12 text-center font-bold text-[11px] border border-[#ADB9C9] rounded px-1 py-0.5 text-[#374355] uppercase"
                                                title={isJa ? '短縮コード' : 'Short badge'}
                                            />
                                            <span className="truncate flex-1 text-[#374355] font-medium">{a.title || 'Lesson'}</span>
                                            <button
                                                type="button"
                                                onClick={() => toggleAppt(a.id)}
                                                className="text-[#8393A7] hover:text-[#D1335B] p-0.5"
                                                title={isJa ? '除外' : 'Remove'}
                                            >
                                                <X size={13} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {showPicker && (
                                <div className="p-2.5 border-t border-[#EBEFF3] space-y-2">
                                    <div className="flex gap-1.5">
                                        <div className="relative flex-1">
                                            <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-[#8393A7]" />
                                            <input
                                                type="text"
                                                value={pickerSearch}
                                                onChange={e => setPickerSearch(e.target.value)}
                                                placeholder={isJa ? '検索...' : 'Search classes or students...'}
                                                className="w-full pl-6 pr-2 py-1 text-xs border border-[#C9D3DF] rounded-lg"
                                            />
                                        </div>
                                        <select
                                            value={pickerClientFilter}
                                            onChange={e => setPickerClientFilter(e.target.value)}
                                            className="text-[11px] border border-[#C9D3DF] rounded-lg px-1.5 py-1 bg-white max-w-[125px]"
                                        >
                                            <option value="all">{isJa ? 'すべて' : 'All'}</option>
                                            <option value="__in_house__">{isJa ? '自宅/個人' : 'In-House'}</option>
                                            {clients.map(c => (
                                                <option key={c.id} value={c.id}>{c.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="max-h-44 overflow-y-auto space-y-1 pr-0.5">
                                        {filteredPool.map(a => {
                                            const checked = selectedIds.includes(a.id);
                                            const cName = a.clientId ? clientsById.get(a.clientId)?.name : '';
                                            return (
                                                <button
                                                    key={a.id}
                                                    type="button"
                                                    onClick={() => toggleAppt(a.id)}
                                                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-xs border transition-colors ${
                                                        checked
                                                            ? 'bg-[#0081D5]/10 border-[#0081D5]/40 text-[#005b96]'
                                                            : 'bg-white border-transparent hover:bg-[#EBEFF3] text-[#374355]'
                                                    }`}
                                                >
                                                    <span className={`w-4 h-4 rounded flex items-center justify-center border flex-shrink-0 ${
                                                        checked ? 'bg-[#0081D5] border-[#0081D5] text-white' : 'border-[#ADB9C9] bg-white'
                                                    }`}>
                                                        {checked && <Check size={11} strokeWidth={3} />}
                                                    </span>
                                                    <span className="min-w-0 flex-1">
                                                        <div className="font-bold truncate">{a.title || 'Lesson'}</div>
                                                        <div className="text-[10px] text-[#64748B] truncate">
                                                            {Logic.formatScheduleTimeSummary(a, lang)}{cName ? ` · ${cName}` : ''}
                                                        </div>
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Front & Back Page Options */}
                        <div className="space-y-2">
                            <div className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
                                {isJa ? '表示内容（表面・裏面）' : 'Content (Front & Back)'}
                            </div>

                            <label className="flex items-center gap-2 text-xs text-[#374355] cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={showTimesInCells}
                                    onChange={e => setShowTimesInCells(e.target.checked)}
                                />
                                <span>{isJa ? 'カレンダー日付内に時刻を表示' : 'Show lesson times inside date cells'}</span>
                            </label>

                            <label className="flex items-center gap-2 text-xs font-bold text-[#374355] cursor-pointer pt-1">
                                <input
                                    type="checkbox"
                                    checked={includeBackPage}
                                    onChange={e => setIncludeBackPage(e.target.checked)}
                                />
                                <span>{isJa ? '裏面（2ページ目）を含める' : 'Include Back Page (Page 2)'}</span>
                            </label>

                            {includeBackPage && (
                                <div className="pl-5 space-y-1.5 text-xs text-[#475569] border-l-2 border-[#0081D5]/30 ml-1.5">
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input type="checkbox" checked={showMonthlyTable} onChange={e => setShowMonthlyTable(e.target.checked)} />
                                        <span>{isJa ? '月別レッスン回数一覧表' : 'Monthly lesson count table'}</span>
                                    </label>
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input type="checkbox" checked={showHolidays} onChange={e => setShowHolidays(e.target.checked)} />
                                        <span>{isJa ? '祝日・休講日の名称一覧' : 'Named holidays & blackout list'}</span>
                                    </label>
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input type="checkbox" checked={showPolicy} onChange={e => setShowPolicy(e.target.checked)} />
                                        <span>
                                            {isJa ? '規約・フッター文' : 'Client policy / notes footer'}
                                            {!hasAnyPolicy && <span className="text-[10px] text-[#8393A7] ml-1">({isJa ? '未設定' : 'empty'})</span>}
                                        </span>
                                    </label>
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input type="checkbox" checked={showDateList} onChange={e => setShowDateList(e.target.checked)} />
                                        <span>{isJa ? '全レッスン日程リスト（詳細）' : 'Full chronological date list'}</span>
                                    </label>
                                    {!showDateList && (
                                        <label className="flex items-center gap-2 cursor-pointer">
                                            <input type="checkbox" checked={includeMemoArea} onChange={e => setIncludeMemoArea(e.target.checked)} />
                                            <span>{isJa ? '余白にメモ欄を表示' : 'Lined notes / make-up memo box'}</span>
                                        </label>
                                    )}
                                </div>
                            )}

                            <label className="flex items-center gap-2 text-xs text-[#374355] cursor-pointer pt-1">
                                <input
                                    type="checkbox"
                                    checked={hideStudentNames}
                                    onChange={e => setHideStudentNames(e.target.checked)}
                                />
                                <span>{isJa ? '生徒名を非表示にする（プライバシー）' : 'Hide student names (privacy)'}</span>
                            </label>
                        </div>

                        {/* Optional custom memo */}
                        <div className="space-y-1">
                            <label className="text-[11px] font-bold text-[#64748B]">
                                {isJa ? '追加メモ（裏面に表示）' : 'Extra Note (shown on back page)'}
                            </label>
                            <textarea
                                rows={2}
                                value={noteText}
                                onChange={e => setNoteText(e.target.value)}
                                placeholder={isJa ? '振替ルールや連絡先など...' : 'Optional make-up note, contact info...'}
                                className="w-full border border-[#ADB9C9] rounded-lg px-2.5 py-1.5 text-xs bg-white text-[#374355] resize-none"
                            />
                        </div>
                    </div>

                    {/* Right Live Preview */}
                    <div className="flex-1 min-w-0 min-h-0 bg-[#DDE4EC] flex flex-col overflow-hidden">
                        {/* Preview page tabs */}
                        <div className="px-4 py-2 bg-[#CFD8E3] border-b border-[#B7C3D1] flex items-center justify-between gap-2 flex-shrink-0">
                            <div className="flex items-center gap-1.5 overflow-x-auto">
                                <Eye size={14} className="text-[#475569] flex-shrink-0 mr-1" />
                                {previewUrls.map((_, idx) => (
                                    <button
                                        key={idx}
                                        type="button"
                                        onClick={() => setActivePreviewIdx(idx)}
                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
                                            activePreviewIdx === idx
                                                ? 'bg-[#374355] text-white shadow-sm'
                                                : 'bg-white/75 text-[#374355] hover:bg-white'
                                        }`}
                                    >
                                        {idx === 0
                                            ? (isJa ? '表面 (1)' : 'Front (1)')
                                            : idx === 1
                                                ? (isJa ? '裏面 (2)' : 'Back (2)')
                                                : `${isJa ? 'ページ' : 'Page'} ${idx + 1}`}
                                    </button>
                                ))}
                                {previewUrls.length === 0 && !isRenderingPreview && (
                                    <span className="text-xs text-[#64748B]">
                                        {isJa ? 'レッスンを1つ以上選択してください' : 'Select at least one lesson'}
                                    </span>
                                )}
                            </div>
                            {isRenderingPreview && (
                                <span className="flex items-center gap-1 text-[11px] font-bold text-[#475569] flex-shrink-0">
                                    <Loader2 size={12} className="animate-spin" />
                                    {isJa ? '更新中...' : 'Updating...'}
                                </span>
                            )}
                        </div>

                        {/* Preview stage */}
                        <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-6 flex items-start justify-center">
                            {previewUrls[activePreviewIdx] ? (
                                <img
                                    src={previewUrls[activePreviewIdx]}
                                    alt={`PDF preview page ${activePreviewIdx + 1}`}
                                    className="bg-white shadow-2xl rounded-sm border border-[#B7C3D1] max-w-full max-h-full object-contain"
                                />
                            ) : (
                                <div className="m-auto flex flex-col items-center gap-2 text-[#64748B] text-sm">
                                    {isRenderingPreview ? (
                                        <>
                                            <Loader2 size={24} className="animate-spin text-[#0081D5]" />
                                            <span>{isJa ? 'プレビューを生成中...' : 'Rendering A4 preview...'}</span>
                                        </>
                                    ) : (
                                        <span>{isJa ? 'プレビューなし' : 'No preview available'}</span>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="px-5 py-3 bg-[#EBEFF3] border-t border-[#C9D3DF] flex items-center justify-between gap-3 flex-shrink-0">
                    <div className="text-xs font-bold text-[#53657D]">
                        A4 {orientation === 'landscape' ? (isJa ? '横' : 'Landscape') : (isJa ? '縦' : 'Portrait')} ·{' '}
                        {previewUrls.length > 0
                            ? (isJa
                                ? `${previewUrls.length}ページ${previewUrls.length === 2 ? '（両面印刷対応）' : ''}`
                                : `${previewUrls.length} page${previewUrls.length === 1 ? '' : 's'}${previewUrls.length === 2 ? ' (duplex ready)' : ''}`)
                            : '—'}
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 rounded-lg text-xs font-bold text-[#53657D] hover:bg-[#DCE3EC]"
                        >
                            {CONSTANTS.TRANSLATIONS[lang].cancel_btn}
                        </button>
                        <button
                            type="button"
                            onClick={handleDownload}
                            disabled={isDownloading || selectedAppts.length === 0}
                            className="px-4 py-2 rounded-lg bg-[#0081D5] hover:bg-[#006db5] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 shadow-sm"
                        >
                            {isDownloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                            {CONSTANTS.TRANSLATIONS[lang].download_pdf}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
