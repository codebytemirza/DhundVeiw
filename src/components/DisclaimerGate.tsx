import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { STRINGS, type Language } from '../lib/i18n';

interface Props {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  onAccept: () => void;
}

export function DisclaimerGate({ language, onLanguageChange, onAccept }: Props) {
  const [checked, setChecked] = useState(false);
  const t = STRINGS[language];
  const isUrdu = language === 'ur';

  return (
    <div
      dir={t.dir}
      className="fixed inset-0 z-50 flex flex-col items-center bg-[#0b0e13] px-safe py-safe overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="disclaimer-heading"
    >
      <div className="my-auto w-full max-w-2xl rounded-2xl border border-white/10 bg-[#131820] p-4 sm:p-7 short:p-4 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-white/10 pb-3.5 sm:pb-5 short:pb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <ShieldAlert className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0">
              <h1
                id="disclaimer-heading"
                className={`text-lg sm:text-xl font-bold leading-snug tracking-tight text-white ${isUrdu ? 'font-urdu' : ''}`}
              >
                {t.disclaimerTitle}
              </h1>
              <p className={`text-xs text-slate-400 mt-0.5 ${isUrdu ? 'font-urdu' : ''}`}>
                {t.disclaimerSubtitle}
              </p>
            </div>
          </div>

          <div
            className="flex self-start sm:self-auto items-center gap-1 rounded-lg bg-[#0b0e13] p-1 border border-white/10 shrink-0"
            role="group"
            aria-label={t.language}
          >
            {(['en', 'ro', 'ur'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onLanguageChange(code)}
                className={`min-h-[36px] sm:min-h-[38px] px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  language === code
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {code === 'en' ? 'EN' : code === 'ro' ? 'Roman' : 'اردو'}
              </button>
            ))}
          </div>
        </div>

        <ul
          className={`mt-3.5 sm:mt-5 short:mt-3 space-y-2 sm:space-y-3 short:space-y-1.5 text-[13px] sm:text-sm short:text-xs text-slate-200 ${
            isUrdu ? 'font-urdu text-right' : 'leading-snug sm:leading-relaxed'
          }`}
        >
          {t.disclaimerPoints.map((point, idx) => (
            <li key={idx} className="flex items-start gap-2.5 sm:gap-3">
              <span
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"
                aria-hidden="true"
              />
              <span>{point}</span>
            </li>
          ))}
        </ul>

        <label className="mt-4 sm:mt-6 short:mt-3 flex min-h-[46px] sm:min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-[#0b0e13] px-3.5 sm:px-4 py-2.5 sm:py-3 text-[13px] sm:text-sm text-slate-100 hover:border-amber-500/50 transition-colors">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="h-5 w-5 shrink-0 accent-amber-500 cursor-pointer"
          />
          <span className={`leading-snug ${isUrdu ? 'font-urdu' : ''}`}>{t.disclaimerAck}</span>
        </label>

        <button
          type="button"
          disabled={!checked}
          onClick={onAccept}
          className="mt-3.5 sm:mt-5 short:mt-3 w-full min-h-[48px] sm:min-h-[52px] rounded-xl bg-amber-500 px-5 text-sm sm:text-base font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-slate-500 cursor-pointer"
        >
          {t.disclaimerAccept}
        </button>
      </div>
    </div>
  );
}
