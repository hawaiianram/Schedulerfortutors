import { Appointment, ClientProfile, Language, PersonalHolidays } from '../types';
import { CONSTANTS } from '../constants';
import { Logic } from './helpers';

export type PdfLayoutMode = 'single' | 'family' | 'school';
export type PdfOrientation = 'portrait' | 'landscape';
export type PdfLanguageMode = 'bilingual' | 'en' | 'ja';

export interface PdfExportOptions {
    title?: string;
    subtitle?: string;
    location?: string;
    client?: ClientProfile;
    clients?: ClientProfile[];
    layout: PdfLayoutMode;
    orientation: PdfOrientation;
    language: PdfLanguageMode;
    includeBackPage: boolean;
    showMonthlyTable: boolean;
    showHolidays: boolean;
    showPolicy: boolean;
    showDateList: boolean;
    showTimesInCells: boolean;
    hideStudentNames: boolean;
    includeMemoArea?: boolean;
    classCodes?: Record<string, string>;
    accentColor?: string;
    noteText?: string;
}

const DISTINCT_PRINT_PALETTE = [
    '#0081D5', // Blue
    '#E05263', // Coral Rose
    '#0D9488', // Teal
    '#D97706', // Amber
    '#7C3AED', // Violet
    '#059669', // Emerald
    '#DB2777', // Magenta
    '#2563EB', // Royal Blue
    '#CA8A04', // Ochre
    '#4F46E5', // Indigo
    '#DC2626', // Crimson
    '#0891B2'  // Cyan
];

const pad2 = (n: number) => String(n).padStart(2, '0');

const hexToRgb = (hex: string): [number, number, number] => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return [0, 129, 213];
    const num = parseInt(clean, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
};

const tintHex = (hex: string, alpha: number): string => {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

const getContrastText = (hex: string): string => {
    const [r, g, b] = hexToRgb(hex);
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    return luma > 170 ? '#1E293B' : '#FFFFFF';
};

export const generateDefaultClassCodes = (appts: Appointment[]): Record<string, string> => {
    const codes: Record<string, string> = {};
    const used = new Set<string>();
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

    appts.forEach((a, idx) => {
        const raw = (a.title || '').trim();
        // Try a short smart code from ASCII title words if possible (e.g. "Kids 1" -> "K1", "Eiken 3" -> "E3")
        let candidate = '';
        const asciiMatch = raw.match(/([A-Za-z]+)[\s_-]*([0-9]+)?/);
        if (asciiMatch) {
            const first = asciiMatch[1][0].toUpperCase();
            if (asciiMatch[2] && asciiMatch[2].length <= 2) {
                candidate = `${first}${asciiMatch[2]}`;
            } else if (asciiMatch[1].length >= 2) {
                candidate = asciiMatch[1].slice(0, 2).toUpperCase();
            } else {
                candidate = first;
            }
        } else if (raw.length > 0 && /[\u3040-\u30FF\u4E00-\u9FFF]/.test(raw)) {
            candidate = raw.slice(0, 1);
        }

        if (!candidate || used.has(candidate)) {
            candidate = idx < letters.length ? letters[idx] : `${idx + 1}`;
        }
        let suffix = 2;
        const base = candidate;
        while (used.has(candidate)) {
            candidate = `${base.slice(0, 1)}${suffix++}`;
        }
        used.add(candidate);
        codes[a.id] = candidate;
    });

    return codes;
};

const assignDistinctColors = (appts: Appointment[]): Map<string, string> => {
    const colorMap = new Map<string, string>();
    const usedHexes = new Set<string>();
    appts.forEach((a, idx) => {
        const preferred = Logic.getApptColor(a).hex;
        if (appts.length === 1 || !usedHexes.has(preferred.toUpperCase())) {
            colorMap.set(a.id, preferred);
            usedHexes.add(preferred.toUpperCase());
        } else {
            const fallback = DISTINCT_PRINT_PALETTE.find(c => !usedHexes.has(c.toUpperCase()))
                || DISTINCT_PRINT_PALETTE[idx % DISTINCT_PRINT_PALETTE.length];
            colorMap.set(a.id, fallback);
            usedHexes.add(fallback.toUpperCase());
        }
    });
    return colorMap;
};

export const suggestPdfDefaults = (
    appts: Appointment[],
    clients: ClientProfile[],
    lang: Language,
    hintClient?: ClientProfile
): PdfExportOptions => {
    const clientById = new Map<string, ClientProfile>();
    clients.forEach(c => clientById.set(c.id, c));

    const uniqueClientIds = Array.from(new Set(appts.map(a => a.clientId).filter(Boolean) as string[]));
    const resolvedClient = hintClient || (uniqueClientIds.length === 1 ? clientById.get(uniqueClientIds[0]) : undefined);
    const resolvedClients = uniqueClientIds.map(id => clientById.get(id)).filter(Boolean) as ClientProfile[];

    const isSchoolLike =
        appts.length >= 4 ||
        (appts.length >= 2 && resolvedClient?.type === 'dispatch');
    const layout: PdfLayoutMode =
        appts.length <= 1 ? 'single' : isSchoolLike ? 'school' : 'family';

    const orientation: PdfOrientation =
        layout === 'school' || (layout === 'family' && appts.length >= 3)
            ? 'landscape'
            : 'portrait';

    const language: PdfLanguageMode =
        resolvedClient?.language === 'ja'
            ? 'ja'
            : resolvedClient?.language === 'en'
                ? 'en'
                : lang === 'ja'
                    ? 'bilingual'
                    : 'bilingual';

    const defaultTitle =
        appts.length === 1
            ? (appts[0].title || 'Untitled Class')
            : resolvedClient?.name
                ? resolvedClient.name
                : layout === 'family'
                    ? (lang === 'ja' ? 'ご家族レッスンスケジュール' : 'Family Lesson Schedule')
                    : (lang === 'ja' ? '年間スケジュール' : 'Combined Lesson Schedule');

    const defaultLocation = Array.from(new Set(
        [
            ...(resolvedClient?.defaultLocation ? [resolvedClient.defaultLocation] : []),
            ...appts.map(a => a.location)
        ].filter(Boolean)
    )).join(' / ');

    const accentColor =
        (resolvedClient?.defaultColor && CONSTANTS.COLORS.find(c => c.name === resolvedClient.defaultColor)?.hex) ||
        (appts.length === 1 ? Logic.getApptColor(appts[0]).hex : '#0081D5');

    return {
        title: defaultTitle,
        subtitle: resolvedClient?.exportNote || '',
        location: defaultLocation,
        client: resolvedClient,
        clients: resolvedClients.length > 0 ? resolvedClients : (resolvedClient ? [resolvedClient] : []),
        layout,
        orientation,
        language,
        includeBackPage: true,
        showMonthlyTable: appts.length > 1 || layout === 'single',
        showHolidays: true,
        showPolicy: Boolean(resolvedClient?.exportFooter),
        showDateList: layout === 'single',
        showTimesInCells: layout === 'single',
        hideStudentNames: false,
        includeMemoArea: true,
        classCodes: generateDefaultClassCodes(appts),
        accentColor,
        noteText: ''
    };
};

const formatScheduleRangeShort = (a: Appointment, language: PdfLanguageMode): string => {
    const dayLabel = (d: number) =>
        language === 'ja'
            ? CONSTANTS.DAYS_JP[d]
            : language === 'en'
                ? CONSTANTS.DAYS[d]
                : `${CONSTANTS.DAYS[d]}/${CONSTANTS.DAYS_JP[d]}`;

    if (Logic.hasCustomDayTimes(a) && a.daysOfWeek) {
        return [...a.daysOfWeek]
            .sort((x, y) => x - y)
            .map(d => {
                const eff = Logic.getEffectiveTime(a, d);
                const endMin = eff.startHour * 60 + eff.startMinute + eff.durationMinutes;
                return `${dayLabel(d)} ${Logic.formatTime(eff.startHour, eff.startMinute)}–${Logic.formatTime(Math.floor(endMin / 60), endMin % 60)}`;
            })
            .join(' · ');
    }
    const days = [...(a.daysOfWeek || [])].sort((x, y) => x - y).map(dayLabel).join('·');
    const endMin = a.startHour * 60 + a.startMinute + a.durationMinutes;
    return `${days} ${Logic.formatTime(a.startHour, a.startMinute)}–${Logic.formatTime(Math.floor(endMin / 60), endMin % 60)}`;
};

const waitForFonts = async () => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    try {
        await Promise.race([
            document.fonts.ready,
            new Promise(resolve => window.setTimeout(resolve, 450))
        ]);
    } catch {
        // Ignore font ready failures
    }
};

export const renderPdfCanvases = async (
    appts: Appointment[],
    personalHolidays: PersonalHolidays,
    academicYearStart: number,
    opts: PdfExportOptions,
    scale = 1
): Promise<HTMLCanvasElement[]> => {
    if (!appts || appts.length === 0 || typeof document === 'undefined') return [];
    await waitForFonts();

    const isLandscape = opts.orientation === 'landscape';
    // Base logical coordinate space: exact A4 @ 200 DPI (1654 x 2339 portrait, 2339 x 1654 landscape)
    const W = isLandscape ? 2339 : 1654;
    const H = isLandscape ? 1654 : 2339;
    const M = isLandscape ? 58 : 64;
    const fontStack = '"Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", "Segoe UI", sans-serif';

    const L = (en: string, ja: string) =>
        opts.language === 'ja' ? ja : opts.language === 'en' ? en : `${en} / ${ja}`;

    const yearLabel = Logic.formatAcademicYear(academicYearStart);
    const accentHex = opts.accentColor || '#0081D5';
    const layout: PdfLayoutMode = opts.layout || (appts.length === 1 ? 'single' : 'family');
    const classCodes = { ...generateDefaultClassCodes(appts), ...(opts.classCodes || {}) };
    const colorByAppt = assignDistinctColors(appts);

    const clientsList: ClientProfile[] = opts.clients && opts.clients.length > 0
        ? opts.clients
        : opts.client
            ? [opts.client]
            : [];

    // Collect dates & monthly counts (Apr=0 .. Mar=11)
    const monthOrder: Array<{ year: number; month0: number; labelEn: string; labelJa: string; shortEn: string }> = [];
    for (let i = 0; i < 12; i++) {
        const m0 = (3 + i) % 12;
        const y = m0 >= 3 ? academicYearStart : academicYearStart + 1;
        const dt = new Date(y, m0, 1);
        monthOrder.push({
            year: y,
            month0: m0,
            labelEn: dt.toLocaleDateString('en-US', { month: 'long' }),
            labelJa: `${m0 + 1}月`,
            shortEn: dt.toLocaleDateString('en-US', { month: 'short' })
        });
    }

    const monthlyCountsByAppt = new Map<string, number[]>();
    const totalByAppt = new Map<string, number>();
    const itemsByDate = new Map<string, Array<{
        appt: Appointment;
        hex: string;
        code: string;
        isSub: boolean;
        lessonNum: number;
        timeShort: string;
        startMinutes: number;
    }>>();

    appts.forEach(a => {
        const hex = colorByAppt.get(a.id) || Logic.getApptColor(a).hex;
        const code = classCodes[a.id] || '';
        const dates = Logic.getAnnualLessonDates(a, personalHolidays, academicYearStart);
        const counts = new Array(12).fill(0);
        dates.forEach(d => {
            const m0 = d.date.getMonth();
            const idx = m0 >= 3 ? m0 - 3 : m0 + 9;
            counts[idx]++;
            const dateStr = Logic.formatDateStr(d.date);
            const eff = Logic.getEffectiveTime(a, d.date.getDay(), dateStr);
            const arr = itemsByDate.get(dateStr) || [];
            arr.push({
                appt: a,
                hex,
                code,
                isSub: d.isSub,
                lessonNum: d.lessonNum,
                timeShort: Logic.formatTime(eff.startHour, eff.startMinute),
                startMinutes: eff.startHour * 60 + eff.startMinute
            });
            itemsByDate.set(dateStr, arr);
        });
        monthlyCountsByAppt.set(a.id, counts);
        totalByAppt.set(a.id, dates.length);
    });

    // Sort items within each date chronologically
    itemsByDate.forEach(arr => {
        arr.sort((a, b) => a.startMinutes - b.startMinutes);
    });

    const totalScheduled = appts.reduce((sum, a) => sum + (totalByAppt.get(a.id) || 0), 0);
    const totalTarget = appts.reduce((sum, a) => sum + (a.targetLessons || 0), 0);

    const nationalHolidays = Logic.getAcademicYearHolidays(academicYearStart);
    const clientBlackoutMap: Record<string, string> = {};
    clientsList.forEach(c => {
        const map = Logic.getClientBlackoutMap(c, academicYearStart);
        Object.entries(map).forEach(([dateStr, label]) => {
            if (!clientBlackoutMap[dateStr]) clientBlackoutMap[dateStr] = label;
            else if (!clientBlackoutMap[dateStr].includes(label)) {
                clientBlackoutMap[dateStr] = `${clientBlackoutMap[dateStr]} / ${label}`;
            }
        });
    });

    const mainTitle = (opts.title || '').trim()
        || (appts.length === 1 ? (appts[0].title || 'Untitled Class') : (opts.client?.name || L('Annual Schedule', '年間スケジュール')));
    const subtitleText = (opts.subtitle || '').trim();
    const locationText = (opts.location || '').trim();

    const canvases: HTMLCanvasElement[] = [];
    let ctx!: CanvasRenderingContext2D;

    const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
        const cr = Math.min(r, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + cr, y);
        ctx.lineTo(x + w - cr, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
        ctx.lineTo(x + w, y + h - cr);
        ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
        ctx.lineTo(x + cr, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
        ctx.lineTo(x, y + cr);
        ctx.quadraticCurveTo(x, y, x + cr, y);
        ctx.closePath();
    };

    const fitText = (text: string, maxW: number): string => {
        if (maxW <= 0) return '';
        if (ctx.measureText(text).width <= maxW) return text;
        let out = text;
        while (out.length > 0 && ctx.measureText(`${out}…`).width > maxW) {
            out = out.slice(0, -1);
        }
        return out.length > 0 ? `${out}…` : '';
    };

    const wrapText = (text: string, maxW: number): string[] => {
        if (!text) return [];
        const lines: string[] = [];
        text.split('\n').forEach(paragraph => {
            const trimmed = paragraph.trim();
            if (!trimmed) {
                lines.push('');
                return;
            }
            const hasSpaces = /\s/.test(trimmed);
            if (!hasSpaces) {
                let current = '';
                for (const ch of trimmed) {
                    const test = current + ch;
                    if (ctx.measureText(test).width > maxW && current) {
                        lines.push(current);
                        current = ch;
                    } else {
                        current = test;
                    }
                }
                if (current) lines.push(current);
            } else {
                const words = trimmed.split(/\s+/);
                let current = '';
                words.forEach(word => {
                    const test = current ? `${current} ${word}` : word;
                    if (ctx.measureText(test).width > maxW && current) {
                        lines.push(current);
                        current = word;
                    } else {
                        current = test;
                    }
                });
                if (current) lines.push(current);
            }
        });
        return lines;
    };

    const createPage = (isFront: boolean, backHeading?: string) => {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(W * scale));
        c.height = Math.max(1, Math.round(H * scale));
        ctx = c.getContext('2d')!;
        ctx.scale(scale, scale);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, W, H);
        canvases.push(c);

        // Top accent bar
        ctx.fillStyle = accentHex;
        ctx.fillRect(0, 0, W, isFront ? 16 : 10);

        if (!isFront) {
            ctx.fillStyle = accentHex;
            ctx.font = `700 22px ${fontStack}`;
            ctx.fillText(fitText(mainTitle, W * 0.55), M, 52);
            ctx.fillStyle = '#64748B';
            ctx.font = `600 18px ${fontStack}`;
            const rightLbl = backHeading || `${yearLabel} ${L('Details & Reference', '詳細・年間一覧')}`;
            ctx.fillText(rightLbl, W - M - ctx.measureText(rightLbl).width, 52);
            ctx.strokeStyle = '#CBD5E1';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(M, 66);
            ctx.lineTo(W - M, 66);
            ctx.stroke();
        }
    };

    // =========================================================================
    // PAGE 1 (FRONT): VISUAL 12-MONTH A4 CALENDAR
    // =========================================================================
    createPage(true);

    let y = isLandscape ? 40 : 48;

    // Header KPI card on top right
    const kpiW = isLandscape ? 250 : 230;
    const kpiH = isLandscape ? 88 : 96;
    const kpiX = W - M - kpiW;
    roundRect(kpiX, y, kpiW, kpiH, 14);
    ctx.fillStyle = tintHex(accentHex, 0.08);
    ctx.fill();
    ctx.strokeStyle = tintHex(accentHex, 0.35);
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = `700 15px ${fontStack}`;
    const kpiTopLbl = L('TOTAL LESSONS', '年間レッスン数');
    ctx.fillText(kpiTopLbl, kpiX + (kpiW - ctx.measureText(kpiTopLbl).width) / 2, y + 26);

    const kpiNumStr = totalTarget > 0 && totalTarget !== totalScheduled
        ? `${totalScheduled} / ${totalTarget}`
        : `${totalScheduled}`;
    ctx.fillStyle = accentHex;
    ctx.font = `800 ${kpiNumStr.length > 5 ? 34 : 42}px ${fontStack}`;
    ctx.fillText(kpiNumStr, kpiX + (kpiW - ctx.measureText(kpiNumStr).width) / 2, y + (isLandscape ? 70 : 76));

    // Left title block
    const titleMaxW = W - M * 2 - kpiW - 28;
    ctx.fillStyle = accentHex;
    ctx.font = `700 17px ${fontStack}`;
    const eyerow = `${yearLabel}  •  ${L('ACADEMIC YEAR SCHEDULE', '年間スケジュール')}${layout === 'family' ? `  •  ${L('FAMILY', 'ご家族用')}` : ''}`;
    ctx.fillText(fitText(eyerow, titleMaxW), M, y + 22);

    ctx.fillStyle = '#1E293B';
    ctx.font = `800 ${isLandscape ? 40 : 42}px ${fontStack}`;
    ctx.fillText(fitText(mainTitle, titleMaxW), M, y + (isLandscape ? 66 : 70));

    const metaParts: string[] = [];
    if (locationText) metaParts.push(`📍 ${locationText}`);
    if (subtitleText) metaParts.push(subtitleText);
    if (appts.length === 1 && !opts.hideStudentNames && appts[0].roster?.length > 0) {
        metaParts.push(`${L('Students', '生徒')}: ${appts[0].roster.join(', ')}`);
    }
    if (metaParts.length > 0) {
        ctx.fillStyle = '#475569';
        ctx.font = `500 18px ${fontStack}`;
        ctx.fillText(fitText(metaParts.join('   •   '), titleMaxW), M, y + (isLandscape ? 94 : 100));
        y += isLandscape ? 110 : 118;
    } else {
        y += isLandscape ? 98 : 106;
    }

    // Divider line
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(M, y);
    ctx.lineTo(W - M, y);
    ctx.stroke();
    y += 14;

    // Color-coded Class Key Bar (NO truncation of class list — adapts columns automatically!)
    const keyGapX = 12;
    const keyGapY = 8;
    const keyCols = appts.length === 1
        ? 1
        : isLandscape
            ? (appts.length <= 2 ? 2 : appts.length <= 6 ? 3 : 4)
            : (appts.length <= 2 ? 1 : appts.length <= 6 ? 2 : 3);
    const keyPillW = (W - M * 2 - keyGapX * (keyCols - 1)) / keyCols;
    const compactKey = appts.length > (isLandscape ? 8 : 6);
    const keyPillH = appts.length === 1 ? 48 : compactKey ? 34 : 42;

    appts.forEach((a, idx) => {
        const col = idx % keyCols;
        const row = Math.floor(idx / keyCols);
        const px = M + col * (keyPillW + keyGapX);
        const py = y + row * (keyPillH + keyGapY);
        const hex = colorByAppt.get(a.id) || '#0081D5';
        const code = classCodes[a.id] || '';
        const cnt = totalByAppt.get(a.id) || 0;
        const target = a.targetLessons || 0;

        roundRect(px, py, keyPillW, keyPillH, 8);
        ctx.fillStyle = tintHex(hex, 0.08);
        ctx.fill();
        ctx.strokeStyle = tintHex(hex, 0.35);
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Badge circle / pill
        const badgeW = layout === 'single' ? 14 : Math.max(28, code.length * 10 + 14);
        const badgeH = layout === 'single' ? 14 : keyPillH - 12;
        const bx = px + 9;
        const by = py + (keyPillH - badgeH) / 2;
        ctx.fillStyle = hex;
        if (layout === 'single') {
            ctx.beginPath();
            ctx.arc(bx + 7, by + 7, 7, 0, Math.PI * 2);
            ctx.fill();
        } else {
            roundRect(bx, by, badgeW, badgeH, 6);
            ctx.fill();
            ctx.fillStyle = getContrastText(hex);
            ctx.font = `800 ${compactKey ? 13 : 15}px ${fontStack}`;
            ctx.fillText(code, bx + (badgeW - ctx.measureText(code).width) / 2, by + badgeH / 2 + (compactKey ? 5 : 5.5));
        }

        // Right count badge
        const cntStr = target > 0 ? `${cnt}/${target}` : `${cnt}`;
        ctx.font = `700 ${compactKey ? 13 : 15}px ${fontStack}`;
        const cntW = ctx.measureText(cntStr).width + 14;
        const cntX = px + keyPillW - cntW - 8;
        roundRect(cntX, py + (keyPillH - (compactKey ? 22 : 26)) / 2, cntW, compactKey ? 22 : 26, 5);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.fillStyle = target > 0 && cnt < target ? '#BE123C' : target > 0 && cnt === target ? '#047857' : '#0369A1';
        ctx.fillText(cntStr, cntX + 7, py + keyPillH / 2 + (compactKey ? 5 : 5.5));

        // Title & schedule text
        const textX = bx + badgeW + 10;
        const textMaxW = Math.max(40, cntX - textX - 10);
        const schedStr = formatScheduleRangeShort(a, opts.language);

        if (appts.length === 1) {
            ctx.fillStyle = '#1E293B';
            ctx.font = `700 20px ${fontStack}`;
            ctx.fillText(fitText(`${a.title || 'Lesson'}    ${schedStr}`, textMaxW), textX, py + 31);
        } else if (compactKey) {
            ctx.fillStyle = '#1E293B';
            ctx.font = `700 14px ${fontStack}`;
            const label = `${a.title || 'Lesson'}  (${schedStr})`;
            ctx.fillText(fitText(label, textMaxW), textX, py + keyPillH / 2 + 5);
        } else {
            ctx.fillStyle = '#1E293B';
            ctx.font = `700 15px ${fontStack}`;
            ctx.fillText(fitText(a.title || 'Lesson', textMaxW), textX, py + 17);
            ctx.fillStyle = '#475569';
            ctx.font = `500 13px ${fontStack}`;
            ctx.fillText(fitText(schedStr, textMaxW), textX, py + 34);
        }
    });

    const keyRows = Math.ceil(appts.length / keyCols);
    y += keyRows * (keyPillH + keyGapY) + 12;

    // 12-Month Calendar Grid
    const legendH = 44;
    const footerH = 38;
    const gridBottom = H - M - footerH - legendH - 12;
    const availH = Math.max(400, gridBottom - y);

    const gCols = isLandscape ? 4 : 3;
    const gRows = isLandscape ? 3 : 4;
    const mGapX = isLandscape ? 18 : 20;
    const mGapY = isLandscape ? 16 : 18;
    const cardW = (W - M * 2 - mGapX * (gCols - 1)) / gCols;
    const cardH = (availH - mGapY * (gRows - 1)) / gRows;

    const weekdayLabels = opts.language === 'ja'
        ? CONSTANTS.DAYS_JP
        : opts.language === 'en'
            ? CONSTANTS.DAYS.map(d => d.slice(0, 2))
            : CONSTANTS.DAYS_JP;

    monthOrder.forEach((mInfo, mIdx) => {
        const gc = mIdx % gCols;
        const gr = Math.floor(mIdx / gCols);
        const cx = M + gc * (cardW + mGapX);
        const cy = y + gr * (cardH + mGapY);

        // Card container
        roundRect(cx, cy, cardW, cardH, 12);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Month Header bar
        const mHdrH = isLandscape ? 34 : 36;
        roundRect(cx, cy, cardW, mHdrH, 12);
        ctx.fillStyle = '#F1F5F9';
        ctx.fill();
        ctx.fillRect(cx, cy + mHdrH - 12, cardW, 12);
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, cy + mHdrH);
        ctx.lineTo(cx + cardW, cy + mHdrH);
        ctx.stroke();

        const mTitle = opts.language === 'ja'
            ? `${mInfo.year}年 ${mInfo.labelJa}`
            : opts.language === 'en'
                ? `${mInfo.labelEn} ${mInfo.year}`
                : `${mInfo.shortEn} ${mInfo.year}  ${mInfo.labelJa}`;
        ctx.fillStyle = accentHex;
        ctx.font = `800 ${isLandscape ? 17 : 18}px ${fontStack}`;
        ctx.fillText(mTitle, cx + 12, cy + (isLandscape ? 23 : 24));

        // Monthly lesson count pill
        const mCount = appts.reduce((s, a) => s + ((monthlyCountsByAppt.get(a.id) || [])[mIdx] || 0), 0);
        if (mCount > 0) {
            const mCntLbl = opts.language === 'ja' ? `${mCount}回` : `${mCount}`;
            ctx.font = `700 13px ${fontStack}`;
            const bw = Math.max(28, ctx.measureText(mCntLbl).width + 14);
            roundRect(cx + cardW - bw - 10, cy + 6, bw, mHdrH - 12, 10);
            ctx.fillStyle = tintHex(accentHex, 0.14);
            ctx.fill();
            ctx.fillStyle = accentHex;
            ctx.fillText(mCntLbl, cx + cardW - bw - 10 + (bw - ctx.measureText(mCntLbl).width) / 2, cy + (isLandscape ? 22 : 23));
        }

        // Weekday strip
        const cellPadX = 6;
        const cellW = (cardW - cellPadX * 2) / 7;
        const wdTop = cy + mHdrH + 17;
        for (let d = 0; d < 7; d++) {
            ctx.font = `700 12px ${fontStack}`;
            ctx.fillStyle = d === 0 ? '#E11D48' : d === 6 ? '#0284C7' : '#64748B';
            const lbl = weekdayLabels[d];
            ctx.fillText(lbl, cx + cellPadX + d * cellW + (cellW - ctx.measureText(lbl).width) / 2, wdTop);
        }

        // Dynamic 5-week vs 6-week row height!
        const firstDow = new Date(mInfo.year, mInfo.month0, 1).getDay();
        const daysInMonth = new Date(mInfo.year, mInfo.month0 + 1, 0).getDate();
        const totalRows = Math.ceil((firstDow + daysInMonth) / 7);
        const gridTopY = cy + mHdrH + 24;
        const cellH = (cardH - mHdrH - 30) / totalRows;

        for (let day = 1; day <= daysInMonth; day++) {
            const slot = firstDow + day - 1;
            const row = Math.floor(slot / 7);
            const col = slot % 7;
            const dx = cx + cellPadX + col * cellW;
            const dy = gridTopY + row * cellH;
            const dStr = `${mInfo.year}-${pad2(mInfo.month0 + 1)}-${pad2(day)}`;
            const isNatHol = Boolean(nationalHolidays[dStr]);
            const isClientBlackout = Boolean(clientBlackoutMap[dStr]);
            const isPersonalBreak = Boolean(personalHolidays[dStr]);
            const dayItems = itemsByDate.get(dStr) || [];

            // Background cell fill
            roundRect(dx + 1.5, dy + 1.5, cellW - 3, cellH - 3, 6);
            if (isNatHol) {
                ctx.fillStyle = '#FFE4E6';
                ctx.fill();
            } else if (isClientBlackout) {
                ctx.fillStyle = '#F3E8FF';
                ctx.fill();
                ctx.strokeStyle = '#C084FC';
                ctx.lineWidth = 1;
                ctx.stroke();
            } else if (isPersonalBreak) {
                ctx.fillStyle = '#FEF3C7';
                ctx.fill();
            } else if (dayItems.length > 0) {
                ctx.fillStyle = layout === 'single' ? tintHex(dayItems[0].hex, 0.13) : '#F8FAFC';
                ctx.fill();
                ctx.strokeStyle = layout === 'single' ? tintHex(dayItems[0].hex, 0.5) : '#E2E8F0';
                ctx.lineWidth = layout === 'single' ? 1.4 : 1;
                ctx.stroke();
            } else {
                ctx.fillStyle = '#FFFFFF';
                ctx.fill();
            }

            // Day number (top-left for multi-class cells, centered-top for single)
            const hasContent = dayItems.length > 0;
            const numTxt = String(day);
            ctx.font = `${hasContent || isNatHol ? '800' : '500'} ${layout === 'single' ? 15 : 13}px ${fontStack}`;
            ctx.fillStyle = isNatHol ? '#BE123C' : col === 0 ? '#E11D48' : col === 6 ? '#0284C7' : hasContent ? '#0F172A' : '#64748B';

            if (layout === 'single') {
                ctx.fillText(numTxt, dx + (cellW - ctx.measureText(numTxt).width) / 2, dy + Math.min(20, cellH * 0.42));
                if (hasContent) {
                    const it = dayItems[0];
                    // Lesson # badge
                    const badgeTxt = `#${it.lessonNum}${it.isSub ? 'S' : ''}`;
                    ctx.font = `700 12px ${fontStack}`;
                    ctx.fillStyle = it.isSub ? '#475569' : it.hex;
                    ctx.fillText(badgeTxt, dx + (cellW - ctx.measureText(badgeTxt).width) / 2, dy + cellH * 0.68);
                    // Optional short time
                    if (opts.showTimesInCells && cellH >= 50) {
                        ctx.font = `600 10.5px ${fontStack}`;
                        ctx.fillStyle = '#475569';
                        ctx.fillText(it.timeShort, dx + (cellW - ctx.measureText(it.timeShort).width) / 2, dy + cellH - 6);
                    }
                }
            } else {
                // Multi-class (Family / School): crisp top-left date number + color-coded code pills!
                ctx.fillText(numTxt, dx + 5, dy + 15);

                if (hasContent) {
                    const chipAreaTop = dy + 19;
                    const chipAreaH = Math.max(12, cellH - 22);
                    const chipAreaW = cellW - 8;

                    if (layout === 'family' && dayItems.length <= 2 && chipAreaW >= 46 && chipAreaH >= 18) {
                        // Family mode: show code + optional time if spacious
                        const rowH = Math.min(18, (chipAreaH - (dayItems.length - 1) * 2) / dayItems.length);
                        dayItems.forEach((it, di) => {
                            const ry = chipAreaTop + di * (rowH + 2);
                            roundRect(dx + 4, ry, chipAreaW, rowH, 4);
                            ctx.fillStyle = it.isSub ? '#475569' : it.hex;
                            ctx.fill();
                            ctx.fillStyle = it.isSub ? '#FFFFFF' : getContrastText(it.hex);
                            const txt = opts.showTimesInCells && chipAreaW >= 58
                                ? `${it.code} ${it.timeShort}`
                                : `${it.code}${it.isSub ? '*' : ''}`;
                            ctx.font = `700 ${Math.min(11.5, Math.max(9.5, rowH - 5))}px ${fontStack}`;
                            const fitted = fitText(txt, chipAreaW - 4);
                            ctx.fillText(fitted, dx + 4 + (chipAreaW - ctx.measureText(fitted).width) / 2, ry + rowH / 2 + 4);
                        });
                    } else {
                        // Compact badge grid (great for multi-class schools or 3+ sibling lessons on same day!)
                        const maxBadges = isLandscape ? 8 : 6;
                        const overflow = dayItems.length > maxBadges;
                        const visible = overflow ? dayItems.slice(0, maxBadges - 1) : dayItems;
                        const totalChips = visible.length + (overflow ? 1 : 0);
                        const bCols = totalChips === 1 ? 1 : totalChips <= 2 ? 2 : (isLandscape ? 3 : 2);
                        const bRows = Math.ceil(totalChips / bCols);
                        const bGap = 2;
                        const bw = (chipAreaW - bGap * (bCols - 1)) / bCols;
                        const bh = Math.min(18, (chipAreaH - bGap * (bRows - 1)) / bRows);

                        visible.forEach((it, bi) => {
                            const bc = bi % bCols;
                            const br = Math.floor(bi / bCols);
                            const bx = dx + 4 + bc * (bw + bGap);
                            const by = chipAreaTop + br * (bh + bGap);
                            roundRect(bx, by, bw, bh, 3.5);
                            ctx.fillStyle = it.isSub ? '#475569' : it.hex;
                            ctx.fill();
                            ctx.fillStyle = it.isSub ? '#FFFFFF' : getContrastText(it.hex);
                            const fontSize = Math.min(11, Math.max(8.5, bh - 4));
                            ctx.font = `800 ${fontSize}px ${fontStack}`;
                            const txt = fitText(it.code, bw - 2);
                            ctx.fillText(txt, bx + (bw - ctx.measureText(txt).width) / 2, by + bh / 2 + fontSize * 0.36);
                        });

                        if (overflow) {
                            const bi = visible.length;
                            const bc = bi % bCols;
                            const br = Math.floor(bi / bCols);
                            const bx = dx + 4 + bc * (bw + bGap);
                            const by = chipAreaTop + br * (bh + bGap);
                            roundRect(bx, by, bw, bh, 3.5);
                            ctx.fillStyle = '#334155';
                            ctx.fill();
                            ctx.fillStyle = '#FFFFFF';
                            const moreTxt = `+${dayItems.length - visible.length}`;
                            const fontSize = Math.min(10, Math.max(8, bh - 4));
                            ctx.font = `700 ${fontSize}px ${fontStack}`;
                            ctx.fillText(moreTxt, bx + (bw - ctx.measureText(moreTxt).width) / 2, by + bh / 2 + fontSize * 0.36);
                        }
                    }
                }
            }
        }
    });

    // Bottom Legend Strip on Front Page
    const legY = H - M - footerH - legendH;
    roundRect(M, legY, W - M * 2, legendH, 10);
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    let lx = M + 20;
    const drawLeg = (fill: string, stroke: string, label: string, isDarkBadge = false) => {
        roundRect(lx, legY + 12, 20, 20, 4);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        if (isDarkBadge) {
            ctx.fillStyle = '#FFFFFF';
            ctx.font = `800 11px ${fontStack}`;
            ctx.fillText('S', lx + 6.5, legY + 26);
        }
        ctx.fillStyle = '#334155';
        ctx.font = `600 14px ${fontStack}`;
        ctx.fillText(label, lx + 28, legY + 27);
        lx += ctx.measureText(label).width + 52;
    };
    drawLeg('#FFE4E6', '#FDA4AF', L('National Holiday', '祝日'));
    drawLeg('#FEF3C7', '#FCD34D', L('Break / No Lesson', '休講日'));
    if (Object.keys(clientBlackoutMap).length > 0) {
        drawLeg('#F3E8FF', '#C084FC', L('Client Blackout', '先方指定休講'));
    }
    drawLeg('#475569', '#334155', L('Substitute', '代講'), true);

    if (opts.includeBackPage) {
        const hint = L('See back page for breakdown & details →', '裏面に月別回数・祝日・詳細あり →');
        ctx.fillStyle = '#64748B';
        ctx.font = `600 14px ${fontStack}`;
        ctx.fillText(hint, W - M - 20 - ctx.measureText(hint).width, legY + 27);
    }

    // =========================================================================
    // PAGE 2+ (BACK): MONTHLY TABLE, NAMED HOLIDAYS, POLICY, MEMO & OPTIONAL DATES
    // =========================================================================
    if (opts.includeBackPage) {
        createPage(false);
        let ty = 104;
        const contentW = W - M * 2;
        const bottomSafe = H - M - 40;

        // 1. Monthly Lesson Count Breakdown Table
        if (opts.showMonthlyTable) {
            ctx.fillStyle = '#1E293B';
            ctx.font = `800 22px ${fontStack}`;
            ctx.fillText(L('Monthly Lesson Count Breakdown', '月別レッスン回数一覧'), M, ty);
            ty += 18;

            const codeColW = layout === 'single' ? 0 : 62;
            const nameColW = isLandscape ? 380 : 280;
            const schedColW = isLandscape ? 310 : 0;
            const totalColW = 86;
            const targetColW = 86;
            const mColW = (contentW - codeColW - nameColW - schedColW - totalColW - targetColW) / 12;
            const hdrH = 48;
            const rowH = Math.max(34, Math.min(44, Math.floor((isLandscape ? 520 : 680) / Math.max(1, appts.length + 2))));

            const drawTblHdr = (startY: number) => {
                roundRect(M, startY, contentW, hdrH, 8);
                ctx.fillStyle = '#374355';
                ctx.fill();
                ctx.fillStyle = '#FFFFFF';
                ctx.font = `700 14px ${fontStack}`;
                ctx.fillText(L('Class / Student', 'クラス・生徒'), M + 14, startY + 29);
                if (schedColW > 0) {
                    ctx.fillText(L('Schedule', '曜日・時間'), M + codeColW + nameColW + 8, startY + 29);
                }
                const mStart = M + codeColW + nameColW + schedColW;
                monthOrder.forEach((m, i) => {
                    const mx = mStart + i * mColW;
                    const primary = opts.language === 'en' ? m.shortEn : m.labelJa;
                    ctx.font = `700 13.5px ${fontStack}`;
                    ctx.fillStyle = '#FFFFFF';
                    ctx.fillText(primary, mx + (mColW - ctx.measureText(primary).width) / 2, startY + (opts.language === 'bilingual' ? 21 : 29));
                    if (opts.language === 'bilingual') {
                        ctx.font = `500 11.5px ${fontStack}`;
                        ctx.fillStyle = '#CBD5E1';
                        ctx.fillText(m.shortEn, mx + (mColW - ctx.measureText(m.shortEn).width) / 2, startY + 38);
                    }
                });
                const totX = mStart + 12 * mColW;
                ctx.font = `700 13.5px ${fontStack}`;
                ctx.fillStyle = '#FFFFFF';
                const totLbl = opts.language === 'ja' ? '合計' : 'Total';
                ctx.fillText(totLbl, totX + (totalColW - ctx.measureText(totLbl).width) / 2, startY + (opts.language === 'bilingual' ? 21 : 29));
                if (opts.language === 'bilingual') {
                    ctx.font = `500 11.5px ${fontStack}`;
                    ctx.fillStyle = '#CBD5E1';
                    ctx.fillText('合計', totX + (totalColW - ctx.measureText('合計').width) / 2, startY + 38);
                }
                const tgtX = totX + totalColW;
                ctx.font = `700 13.5px ${fontStack}`;
                ctx.fillStyle = '#FFFFFF';
                const tgtLbl = opts.language === 'ja' ? '目標' : 'Target';
                ctx.fillText(tgtLbl, tgtX + (targetColW - ctx.measureText(tgtLbl).width) / 2, startY + (opts.language === 'bilingual' ? 21 : 29));
                if (opts.language === 'bilingual') {
                    ctx.font = `500 11.5px ${fontStack}`;
                    ctx.fillStyle = '#CBD5E1';
                    ctx.fillText('目標', tgtX + (targetColW - ctx.measureText('目標').width) / 2, startY + 38);
                }
            };

            drawTblHdr(ty);
            ty += hdrH;

            const colTotals = new Array(12).fill(0);
            appts.forEach((a, idx) => {
                if (ty + rowH > bottomSafe - 100) {
                    createPage(false);
                    ty = 96;
                    drawTblHdr(ty);
                    ty += hdrH;
                }
                const counts = monthlyCountsByAppt.get(a.id) || new Array(12).fill(0);
                const rowSum = counts.reduce((s, n) => s + n, 0);
                counts.forEach((n, i) => { colTotals[i] += n; });
                const hex = colorByAppt.get(a.id) || '#0081D5';
                const code = classCodes[a.id] || '';

                ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
                ctx.fillRect(M, ty, contentW, rowH);
                ctx.strokeStyle = '#E2E8F0';
                ctx.lineWidth = 1;
                ctx.strokeRect(M, ty, contentW, rowH);

                if (codeColW > 0) {
                    const bw = Math.max(30, code.length * 10 + 14);
                    const bh = Math.min(26, rowH - 10);
                    roundRect(M + 10, ty + (rowH - bh) / 2, bw, bh, 5);
                    ctx.fillStyle = hex;
                    ctx.fill();
                    ctx.fillStyle = getContrastText(hex);
                    ctx.font = `800 13px ${fontStack}`;
                    ctx.fillText(code, M + 10 + (bw - ctx.measureText(code).width) / 2, ty + rowH / 2 + 5);
                } else {
                    ctx.fillStyle = hex;
                    ctx.beginPath();
                    ctx.arc(M + 16, ty + rowH / 2, 6, 0, Math.PI * 2);
                    ctx.fill();
                }

                const nameX = M + (codeColW > 0 ? codeColW : 30);
                ctx.fillStyle = '#1E293B';
                ctx.font = `700 15px ${fontStack}`;
                ctx.fillText(fitText(a.title || 'Lesson', nameColW - (codeColW > 0 ? 10 : 38)), nameX, ty + rowH / 2 + 5.5);

                if (schedColW > 0) {
                    ctx.fillStyle = '#475569';
                    ctx.font = `500 13.5px ${fontStack}`;
                    ctx.fillText(fitText(formatScheduleRangeShort(a, opts.language), schedColW - 16), M + codeColW + nameColW + 8, ty + rowH / 2 + 5);
                }

                const mStart = M + codeColW + nameColW + schedColW;
                ctx.font = `600 15px ${fontStack}`;
                counts.forEach((n, i) => {
                    const mx = mStart + i * mColW;
                    ctx.fillStyle = n > 0 ? '#1E293B' : '#CBD5E1';
                    const s = n > 0 ? String(n) : '–';
                    ctx.fillText(s, mx + (mColW - ctx.measureText(s).width) / 2, ty + rowH / 2 + 5.5);
                });

                const totX = mStart + 12 * mColW;
                const met = rowSum === a.targetLessons;
                ctx.font = `800 15px ${fontStack}`;
                ctx.fillStyle = met ? '#047857' : rowSum < a.targetLessons ? '#BE123C' : '#0369A1';
                const rs = String(rowSum);
                ctx.fillText(rs, totX + (totalColW - ctx.measureText(rs).width) / 2, ty + rowH / 2 + 5.5);

                const tgtX = totX + totalColW;
                ctx.fillStyle = '#64748B';
                ctx.font = `600 15px ${fontStack}`;
                const ts = String(a.targetLessons);
                ctx.fillText(ts, tgtX + (targetColW - ctx.measureText(ts).width) / 2, ty + rowH / 2 + 5.5);

                ty += rowH;
            });

            // Grand Total Row (show when multiple classes)
            if (appts.length > 1) {
                ctx.fillStyle = tintHex(accentHex, 0.08);
                ctx.fillRect(M, ty, contentW, rowH + 2);
                ctx.strokeStyle = tintHex(accentHex, 0.45);
                ctx.lineWidth = 1.6;
                ctx.strokeRect(M, ty, contentW, rowH + 2);
                ctx.fillStyle = accentHex;
                ctx.font = `800 15px ${fontStack}`;
                ctx.fillText(L('TOTAL', '合計'), M + 14, ty + rowH / 2 + 6);
                const mStart = M + codeColW + nameColW + schedColW;
                colTotals.forEach((n, i) => {
                    const mx = mStart + i * mColW;
                    const s = String(n);
                    ctx.fillText(s, mx + (mColW - ctx.measureText(s).width) / 2, ty + rowH / 2 + 6);
                });
                const totX = mStart + 12 * mColW;
                const gTot = String(totalScheduled);
                ctx.fillText(gTot, totX + (totalColW - ctx.measureText(gTot).width) / 2, ty + rowH / 2 + 6);
                const gTgt = String(totalTarget);
                ctx.fillText(gTgt, totX + totalColW + (targetColW - ctx.measureText(gTgt).width) / 2, ty + rowH / 2 + 6);
                ty += rowH + 2;
            }
            ty += 28;
        }

        // 2. Named Holidays, School Breaks & Client Blackout Rules
        if (opts.showHolidays) {
            const ruleLines: string[] = [];
            if (clientsList.some(c => c.skipNationalHolidays !== false) || clientsList.length === 0) {
                ruleLines.push(`• ${L('Japanese National Holidays', '日本の祝日')}`);
            }
            if (clientsList.some(c => c.observeObon !== false) || clientsList.length === 0) {
                ruleLines.push(`• ${L('Obon Break', 'お盆休み')}: 8/13 – 8/16`);
            }
            if (clientsList.some(c => c.observeSummerVacation) || appts.some(a => a.observeSummerVacation)) {
                ruleLines.push(`• ${L('Summer Vacation', '夏休み')}: 7/20 – 8/31`);
            }
            if (clientsList.some(c => c.skipFifthWeek)) {
                ruleLines.push(`• ${L('5th Weeks: Buffer / No regular lesson', '第5週: 原則休講（予備日）')}`);
            }
            clientsList.forEach(c => {
                (c.recurringBlackouts || []).forEach(r => {
                    ruleLines.push(`• ${clientsList.length > 1 ? `[${c.name}] ` : ''}${r.label}: ${Logic.formatRecurringBlackoutRange(r)}`);
                });
                (c.oneOffBlackouts || []).forEach(b => {
                    const range = b.startDate === b.endDate ? b.startDate : `${b.startDate} – ${b.endDate}`;
                    ruleLines.push(`• ${clientsList.length > 1 ? `[${c.name}] ` : ''}${b.label}: ${range}`);
                });
            });

            // Actual named holidays for this academic year
            const natEntries = Object.entries(nationalHolidays).sort(([a], [b]) => a.localeCompare(b));
            const personalEntries = Object.entries(personalHolidays)
                .filter(([d]) => !nationalHolidays[d])
                .sort(([a], [b]) => a.localeCompare(b));

            const holCols = isLandscape ? 4 : 3;
            const natRows = Math.ceil(natEntries.length / holCols);
            const persRows = Math.ceil(personalEntries.length / holCols);
            const lineH = 24;
            const boxH =
                46 +
                (ruleLines.length > 0 ? Math.ceil(ruleLines.length / 2) * lineH + 14 : 0) +
                (natEntries.length > 0 ? 28 + natRows * 22 : 0) +
                (personalEntries.length > 0 ? 28 + persRows * 22 : 0) +
                16;

            if (ty + boxH > bottomSafe) {
                createPage(false);
                ty = 96;
            }

            roundRect(M, ty, contentW, boxH, 12);
            ctx.fillStyle = '#FFFBEB';
            ctx.fill();
            ctx.strokeStyle = '#FCD34D';
            ctx.lineWidth = 1.6;
            ctx.stroke();

            let hy = ty + 32;
            ctx.fillStyle = '#92400E';
            ctx.font = `800 18px ${fontStack}`;
            ctx.fillText(L('Holidays & No-Lesson Dates', '祝日・休講日一覧'), M + 20, hy);
            hy += 26;

            if (ruleLines.length > 0) {
                const halfW = (contentW - 60) / 2;
                ctx.font = `600 14px ${fontStack}`;
                ctx.fillStyle = '#78350F';
                ruleLines.forEach((line, i) => {
                    const col = i % 2;
                    const row = Math.floor(i / 2);
                    ctx.fillText(fitText(line, halfW), M + 20 + col * (halfW + 20), hy + row * lineH);
                });
                hy += Math.ceil(ruleLines.length / 2) * lineH + 14;
            }

            const drawDateGrid = (heading: string, entries: [string, string][], color: string) => {
                if (entries.length === 0) return;
                ctx.fillStyle = color;
                ctx.font = `700 14px ${fontStack}`;
                ctx.fillText(heading, M + 20, hy);
                hy += 22;
                const colW = (contentW - 40) / holCols;
                ctx.font = `500 13px ${fontStack}`;
                ctx.fillStyle = '#475569';
                entries.forEach(([dateStr, label], i) => {
                    const col = i % holCols;
                    const row = Math.floor(i / holCols);
                    const [, mm, dd] = dateStr.split('-');
                    const d = new Date(Number(dateStr.slice(0, 4)), Number(mm) - 1, Number(dd));
                    const wLbl = opts.language === 'en' ? CONSTANTS.DAYS[d.getDay()] : CONSTANTS.DAYS_JP[d.getDay()];
                    const txt = `${Number(mm)}/${Number(dd)}(${wLbl}) ${label}`;
                    ctx.fillText(fitText(txt, colW - 14), M + 20 + col * colW, hy + row * 22);
                });
                hy += Math.ceil(entries.length / holCols) * 22 + 10;
            };

            drawDateGrid(L(`National Holidays (${natEntries.length})`, `国民の祝日 (${natEntries.length}日)`), natEntries, '#BE123C');
            drawDateGrid(L(`Breaks / School Events (${personalEntries.length})`, `休講・イベント日 (${personalEntries.length}日)`), personalEntries, '#B45309');

            ty += boxH + 24;
        }

        // 3. Policy & Notes Footer Box
        const policyBlocks: string[] = [];
        if (opts.showPolicy) {
            clientsList.forEach(c => {
                if (c.exportFooter?.trim()) {
                    policyBlocks.push(clientsList.length > 1 ? `[${c.name}] ${c.exportFooter.trim()}` : c.exportFooter.trim());
                }
            });
        }
        if (opts.noteText?.trim()) {
            policyBlocks.push(opts.noteText.trim());
        }
        if (policyBlocks.length > 0) {
            ctx.font = `500 15px ${fontStack}`;
            const wrapped = wrapText(policyBlocks.join('\n\n'), contentW - 44);
            const fh = wrapped.length * 24 + 54;
            if (ty + fh > bottomSafe) {
                createPage(false);
                ty = 96;
            }
            roundRect(M, ty, contentW, fh, 12);
            ctx.fillStyle = '#F8FAFC';
            ctx.fill();
            ctx.strokeStyle = '#CBD5E1';
            ctx.lineWidth = 1.6;
            ctx.stroke();

            ctx.fillStyle = '#334155';
            ctx.font = `800 17px ${fontStack}`;
            ctx.fillText(L('Policy & Notes', '規約・ご案内'), M + 22, ty + 30);

            ctx.fillStyle = '#475569';
            ctx.font = `500 15px ${fontStack}`;
            wrapped.forEach((line, i) => {
                ctx.fillText(line, M + 22, ty + 58 + i * 24);
            });
            ty += fh + 24;
        }

        // 4. Optional Lined Memo Box (fills spare room nicely when Date List is OFF)
        if (!opts.showDateList && opts.includeMemoArea !== false && bottomSafe - ty >= 150) {
            const memoH = Math.min(260, bottomSafe - ty - 12);
            roundRect(M, ty, contentW, memoH, 12);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
            ctx.strokeStyle = '#CBD5E1';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.fillStyle = '#64748B';
            ctx.font = `700 16px ${fontStack}`;
            ctx.fillText(L('Notes / Make-Up Dates Memo', 'メモ・振替レッスン記録'), M + 22, ty + 30);
            ctx.strokeStyle = '#E2E8F0';
            ctx.lineWidth = 1;
            for (let ly = ty + 62; ly < ty + memoH - 18; ly += 34) {
                ctx.beginPath();
                ctx.moveTo(M + 22, ly);
                ctx.lineTo(M + contentW - 22, ly);
                ctx.stroke();
            }
            ty += memoH + 20;
        }

        // 5. Optional Full Chronological Schedule List
        if (opts.showDateList) {
            const schedule = Logic.getCombinedSchedule(appts, personalHolidays, academicYearStart);
            const grouped: Record<string, typeof schedule> = {};
            schedule.forEach(day => {
                const key = `${day.date.getFullYear()}-${pad2(day.date.getMonth())}`;
                if (!grouped[key]) grouped[key] = [];
                grouped[key].push(day);
            });
            const sortedKeys = Object.keys(grouped).sort();

            if (ty + 220 > bottomSafe) {
                createPage(false, `${yearLabel} ${L('Full Schedule Dates', '年間レッスン日程一覧')}`);
                ty = 98;
            }

            ctx.fillStyle = '#1E293B';
            ctx.font = `800 22px ${fontStack}`;
            ctx.fillText(L('Full Schedule Dates', '年間レッスン日程一覧'), M, ty);
            ty += 28;

            const colCount = isLandscape ? 4 : 3;
            const colGap = 24;
            const colW = (contentW - colGap * (colCount - 1)) / colCount;
            let col = 0;
            let colTopY = ty;
            let curY = ty;

            const nextColumn = () => {
                col++;
                if (col >= colCount) {
                    createPage(false, `${yearLabel} ${L('Full Schedule Dates', '年間レッスン日程一覧')}`);
                    col = 0;
                    colTopY = 96;
                }
                curY = colTopY;
            };

            sortedKeys.forEach(key => {
                const monthDays = grouped[key];
                const firstDate = monthDays[0].date;
                const monthHdr = opts.language === 'ja'
                    ? `${firstDate.getFullYear()}年 ${firstDate.getMonth() + 1}月`
                    : opts.language === 'en'
                        ? firstDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
                        : `${firstDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} / ${firstDate.getMonth() + 1}月`;

                if (curY + 84 > bottomSafe) nextColumn();

                const drawHdr = (x: number, hy: number, cont: boolean) => {
                    ctx.fillStyle = accentHex;
                    ctx.font = `800 17px ${fontStack}`;
                    ctx.fillText(cont ? `${monthHdr} (cont.)` : monthHdr, x, hy);
                    ctx.strokeStyle = '#CBD5E1';
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.moveTo(x, hy + 7);
                    ctx.lineTo(x + colW, hy + 7);
                    ctx.stroke();
                };

                drawHdr(M + col * (colW + colGap), curY, false);
                curY += 26;

                monthDays.forEach(day => {
                    const dow = day.date.getDay();
                    const wLbl = opts.language === 'en' ? CONSTANTS.DAYS[dow] : CONSTANTS.DAYS_JP[dow];
                    const dateTxt = `${day.date.getMonth() + 1}/${day.date.getDate()} (${wLbl})`;
                    const detailTxt = appts.length === 1
                        ? `#${day.items[0].lessonNum}  ${day.items[0].timeStr}${day.items[0].isSub ? ` (${L('Sub', '代')})` : ''}`
                        : day.items.map(it => {
                            const code = classCodes[it.appt.id] || '';
                            const tag = layout === 'school' ? `${code}:` : '';
                            return `${tag}${it.appt.title || 'Lesson'}${it.isSub ? `(${L('Sub', '代')})` : ''}`;
                        }).join(', ');

                    const dateW = 104;
                    ctx.font = `500 13.5px ${fontStack}`;
                    const lines = wrapText(detailTxt, colW - dateW);
                    const rh = Math.max(22, lines.length * 18 + 6);

                    if (curY + rh > bottomSafe) {
                        nextColumn();
                        drawHdr(M + col * (colW + colGap), curY, true);
                        curY += 26;
                    }

                    const rx = M + col * (colW + colGap);
                    ctx.fillStyle = dow === 0 ? '#E11D48' : dow === 6 ? '#0284C7' : '#334155';
                    ctx.font = `700 13.5px ${fontStack}`;
                    ctx.fillText(dateTxt, rx, curY);

                    ctx.font = `500 13.5px ${fontStack}`;
                    ctx.fillStyle = '#334155';
                    lines.forEach((ln, li) => ctx.fillText(ln, rx + dateW, curY + li * 18));

                    curY += rh;
                });

                curY += 16;
            });
        }
    }

    // Stamp page numbers & generated date on every page
    const genDate = new Date().toLocaleDateString('en-CA');
    canvases.forEach((c, idx) => {
        const cctx = c.getContext('2d')!;
        cctx.fillStyle = '#94A3B8';
        cctx.font = `500 14px ${fontStack}`;
        const leftFoot = `${L('Generated', '作成日')} ${genDate}${opts.client?.name ? `  •  ${opts.client.name}` : ''}`;
        cctx.fillText(leftFoot, M, H - 28);
        const rightFoot = `${L('Page', 'ページ')} ${idx + 1} / ${canvases.length}`;
        cctx.fillText(rightFoot, W - M - cctx.measureText(rightFoot).width, H - 28);
    });

    return canvases;
};

export const downloadA4Pdf = async (
    appts: Appointment[],
    personalHolidays: PersonalHolidays,
    academicYearStart: number,
    opts: PdfExportOptions
): Promise<{ pageCount: number; filename: string } | null> => {
    if (!appts || appts.length === 0) return null;
    const { jsPDF } = await import('jspdf');
    const yearLabel = Logic.formatAcademicYear(academicYearStart);
    const safeBase = Logic.sanitizeFilename(opts.title || (appts.length === 1 ? appts[0].title : 'Schedule'), 'Schedule');
    const filename = `${safeBase}_${yearLabel}.pdf`;

    const canvases = await renderPdfCanvases(appts, personalHolidays, academicYearStart, opts, 1);
    if (canvases.length === 0) return null;

    const isLandscape = opts.orientation === 'landscape';
    const doc = new jsPDF({
        orientation: opts.orientation,
        unit: 'mm',
        format: 'a4'
    });
    const pw = isLandscape ? 297 : 210;
    const ph = isLandscape ? 210 : 297;

    canvases.forEach((c, idx) => {
        if (idx > 0) doc.addPage('a4', opts.orientation);
        doc.addImage(c.toDataURL('image/png'), 'PNG', 0, 0, pw, ph);
    });

    doc.save(filename);
    return { pageCount: canvases.length, filename };
};
