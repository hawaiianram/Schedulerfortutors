import React from 'react';
import { Language } from '../types';
import { CONSTANTS } from '../constants';

interface Props {
    selectedWeeks: number[]; // sorted unique subset of 1..5
    onChange: (nextWeeks: number[]) => void;
    lang: Language;
    compact?: boolean;
    showOverrideHint?: boolean;
}

const PRESETS: Array<{ weeks: number[]; key: 'week_preset_every' | 'week_preset_1_4' | 'week_preset_123' | 'week_preset_13' | 'week_preset_24' | 'week_preset_1' }> = [
    { weeks: [1, 2, 3, 4, 5], key: 'week_preset_every' },
    { weeks: [1, 2, 3, 4], key: 'week_preset_1_4' },
    { weeks: [1, 2, 3], key: 'week_preset_123' },
    { weeks: [1, 3], key: 'week_preset_13' },
    { weeks: [2, 4], key: 'week_preset_24' },
    { weeks: [1], key: 'week_preset_1' }
];

export const WeeksOfMonthPicker: React.FC<Props> = ({
    selectedWeeks,
    onChange,
    lang,
    compact = false,
    showOverrideHint = false
}) => {
    const t = CONSTANTS.TRANSLATIONS[lang];
    const weekLabels = [t.week_short_1, t.week_short_2, t.week_short_3, t.week_short_4, t.week_short_5];
    const sorted = [...selectedWeeks].sort((a, b) => a - b);
    const currentKey = sorted.join(',');

    const toggleWeek = (weekNum: number) => {
        if (sorted.includes(weekNum)) {
            if (sorted.length <= 1) return; // Always keep at least 1 week selected
            onChange(sorted.filter(w => w !== weekNum));
        } else {
            onChange([...sorted, weekNum].sort((a, b) => a - b));
        }
    };

    const countLabel = sorted.length >= 5
        ? `${t.freq_weekly} (4–5 ${t.weeks_per_month_hint})`
        : `${sorted.length} ${t.weeks_per_month_hint}`;

    return (
        <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
            <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">{t.weeks_of_month_label}</label>
                <span className="text-[11px] font-medium text-[#0081D5] whitespace-nowrap">{countLabel}</span>
            </div>

            {/* Interactive 1st..5th week pills */}
            <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 4, 5].map((wk, idx) => {
                    const active = sorted.includes(wk);
                    return (
                        <button
                            key={wk}
                            type="button"
                            onClick={() => toggleWeek(wk)}
                            aria-pressed={active}
                            className={`py-1.5 px-1 rounded-lg border text-xs font-semibold transition-all ${
                                active
                                    ? 'bg-[#0081D5]/10 border-[#0081D5] text-[#0081D5]'
                                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                            }`}
                        >
                            {weekLabels[idx]}
                        </button>
                    );
                })}
            </div>

            {/* Quick presets */}
            <div className="flex flex-wrap gap-1.5">
                {PRESETS.map(p => {
                    const key = p.weeks.join(',');
                    const isExact = currentKey === key;
                    return (
                        <button
                            key={key}
                            type="button"
                            onClick={() => onChange([...p.weeks])}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors ${
                                isExact
                                    ? 'bg-slate-800 border-slate-800 text-white'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                            }`}
                        >
                            {t[p.key]}
                        </button>
                    );
                })}
            </div>

            {showOverrideHint && (
                <p className="text-[10px] text-slate-400">{t.week_custom_override_hint}</p>
            )}
        </div>
    );
};
