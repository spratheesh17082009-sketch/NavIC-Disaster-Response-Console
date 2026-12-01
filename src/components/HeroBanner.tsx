import { useState } from 'react';
import { Download, Pause, Play, Volume2 } from 'lucide-react';
import { TRANSLATIONS, type LanguageCode } from '../lib/i18n';

interface HeroBannerProps {
  lang: LanguageCode;
  onLangChange: (lang: LanguageCode) => void;
  onDecreaseFont: () => void;
  onIncreaseFont: () => void;
  highContrast: boolean;
  onToggleHighContrast: () => void;
  onReadAloud: () => void;
  onExportCsv: () => void;
  paused: boolean;
  onTogglePaused: () => void;
}

export function HeroBanner({
  lang,
  onLangChange,
  onDecreaseFont,
  onIncreaseFont,
  highContrast,
  onToggleHighContrast,
  onReadAloud,
  onExportCsv,
  paused,
  onTogglePaused,
}: HeroBannerProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const t = TRANSLATIONS[lang];

  return (
    <section className="relative overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-white">
      {!heroImgFailed && (
        <img
          src="/src/assets/images/hero_flood_recon_1796101293120.jpg"
          alt="Aerial flood response view showing rescue boats navigating flooded Indian coastal neighborhoods"
          referrerPolicy="no-referrer"
          onError={() => setHeroImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-center opacity-55"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-slate-950/95 via-slate-950/80 to-slate-950/45" />

      <div className="relative z-10 flex flex-col justify-between gap-5 p-5 lg:flex-row lg:items-end lg:p-6">
        <div className="max-w-2xl">
          <div className="flex items-center gap-3 text-xs font-semibold text-amber-300">
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
              <circle cx="12" cy="12" r="10" fill="none" stroke="rgba(245,158,11,0.4)" strokeWidth="1.5" />
              <circle cx="12" cy="12" r="5" fill="none" stroke="rgba(245,158,11,0.4)" strokeWidth="1" />
              <g className="radar-sweep-anim">
                <path d="M12 12 L12 2 A10 10 0 0 1 20.6 7 Z" fill="rgba(245,158,11,0.45)" />
                <line x1="12" y1="12" x2="12" y2="2" stroke="#fbbf24" strokeWidth="1.8" />
              </g>
            </svg>
            <span>PromptWars × TechSpark · ISRO NavIC &amp; EOS-04 Flood Response</span>
          </div>

          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-4xl [text-wrap:balance]">
            {t.title}
          </h1>
          <p className="mt-1.5 text-sm text-slate-200 max-w-xl">{t.subtitle}</p>
        </div>

        <div
          role="toolbar"
          aria-label="Accessibility and mission controls"
          className="flex flex-wrap items-center gap-2"
        >
          <select
            aria-label="Language"
            value={lang}
            onChange={(e) => onLangChange(e.target.value as LanguageCode)}
            className="min-h-[36px] rounded-lg border border-slate-600 bg-slate-900/90 px-2.5 py-1 text-xs font-semibold text-white cursor-pointer"
          >
            <option value="en">English</option>
            <option value="hi">हिन्दी</option>
            <option value="ta">தமிழ்</option>
          </select>

          <button
            type="button"
            onClick={onDecreaseFont}
            aria-label="Decrease text size"
            className="min-h-[36px] rounded-lg border border-slate-600 bg-slate-900/90 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            A−
          </button>
          <button
            type="button"
            onClick={onIncreaseFont}
            aria-label="Increase text size"
            className="min-h-[36px] rounded-lg border border-slate-600 bg-slate-900/90 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            A+
          </button>

          <button
            type="button"
            aria-pressed={highContrast}
            onClick={onToggleHighContrast}
            className={`min-h-[36px] rounded-lg border px-3 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
              highContrast
                ? 'border-amber-400 bg-amber-400 text-slate-950'
                : 'border-slate-600 bg-slate-900/90 text-white hover:bg-slate-800'
            }`}
          >
            {t.highContrast}
          </button>

          <button
            type="button"
            onClick={onReadAloud}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900/90 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t.readAloud}
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-900/90 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t.exportCsv}
          </button>

          <button
            type="button"
            onClick={onTogglePaused}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-sky-400 whitespace-nowrap cursor-pointer"
          >
            {paused ? (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {t.resume}
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                {t.pause}
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
