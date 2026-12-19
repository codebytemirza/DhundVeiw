import { AlertTriangle, WifiOff } from 'lucide-react';
import type { HazeBand } from '../lib/haze';
import type { Translations } from '../lib/i18n';
import type { CollisionAdvisory } from '../lib/ai/yoloParse';

interface Props {
  t: Translations;
  fps: number;
  hazeBand: HazeBand;
  aiBackend: 'webgpu' | 'wasm' | 'none';
  potholeCount: number;
  cvStatus: 'idle' | 'loading' | 'ready' | 'error';
  perfMode: boolean;
  isOffline: boolean;
  comparingRaw: boolean;
  isTestPattern: boolean;
  collision: CollisionAdvisory | null;
  nearPothole: boolean;
  dir: 'ltr' | 'rtl';
}

export function Hud({
  t,
  fps,
  hazeBand,
  aiBackend,
  potholeCount,
  cvStatus,
  perfMode,
  isOffline,
  comparingRaw,
  isTestPattern,
  collision,
  nearPothole,
  dir,
}: Props) {
  const hazeLabel =
    hazeBand === 'high' ? t.hazeHigh : hazeBand === 'medium' ? t.hazeMedium : t.hazeLow;
  const hazeColor =
    hazeBand === 'high'
      ? 'text-red-400'
      : hazeBand === 'medium'
        ? 'text-amber-400'
        : 'text-emerald-400';

  const aiLabel =
    aiBackend === 'webgpu' ? 'WebGPU' : aiBackend === 'wasm' ? 'WASM' : t.aiNone;

  return (
    <header
      dir={dir}
      className="pointer-events-none fixed top-0 left-0 right-0 z-20 pt-safe px-safe"
    >
      {/* Compact high-contrast telemetry strip — clean unboxed typography */}
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-2.5 sm:gap-x-3 gap-y-0.5 rounded-xl bg-[#0b0e13]/82 backdrop-blur-md border border-white/10 px-2.5 py-1.5 sm:px-3.5 sm:py-2 short:py-1 text-[11px] sm:text-sm short:text-xs overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-3 font-medium min-w-0">
          <span className="font-display text-sm sm:text-lg short:text-sm font-bold tracking-wide text-amber-400 whitespace-nowrap">
            {t.appName}
          </span>
          <span className="text-white/25" aria-hidden="true">·</span>
          <span className="tabular-nums text-slate-100 whitespace-nowrap">
            {t.fps} <strong className="text-white">{fps}</strong>
          </span>
          <span className="text-white/25" aria-hidden="true">·</span>
          <span className="whitespace-nowrap text-slate-300">
            {t.haze}: <strong className={hazeColor}>{hazeLabel}</strong>
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 text-slate-300 font-medium min-w-0 flex-wrap">
          <span className="whitespace-nowrap">
            {t.aiBackend}: <strong className="text-slate-100">{aiLabel}</strong>
          </span>
          <span className="text-white/25" aria-hidden="true">·</span>
          <span className="tabular-nums whitespace-nowrap">
            {t.potholes}:{' '}
            <strong className={potholeCount > 0 ? 'text-amber-400' : 'text-emerald-400'}>
              {potholeCount}
            </strong>
          </span>
          {cvStatus === 'loading' && (
            <>
              <span className="text-white/25" aria-hidden="true">·</span>
              <span className="text-amber-300 whitespace-nowrap">{t.cvLoading}</span>
            </>
          )}
          {cvStatus === 'error' && (
            <>
              <span className="text-white/25" aria-hidden="true">·</span>
              <span className="text-red-400 whitespace-nowrap">{t.cvError}</span>
            </>
          )}
          {perfMode && (
            <>
              <span className="text-white/25" aria-hidden="true">·</span>
              <span className="text-amber-400 font-semibold whitespace-nowrap">
                <span className="hidden sm:inline">{t.perfMode}</span>
                <span className="sm:hidden">Perf</span>
              </span>
            </>
          )}
          {isTestPattern && (
            <>
              <span className="text-white/25" aria-hidden="true">·</span>
              <span className="text-sky-300 whitespace-nowrap">
                <span className="hidden sm:inline">{t.testPatternLabel}</span>
                <span className="sm:hidden">Test</span>
              </span>
            </>
          )}
          {isOffline && (
            <>
              <span className="text-white/25" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-amber-300 whitespace-nowrap">
                <WifiOff className="h-3.5 w-3.5" />
                Offline
              </span>
            </>
          )}
        </div>
      </div>

      {/* Prominent driver alert banner */}
      {comparingRaw && (
        <div className="mx-auto mt-2 w-fit rounded-lg bg-slate-900/90 border border-white/25 px-4 py-1.5 text-sm font-bold tracking-wide text-white">
          {t.comparingRaw}
        </div>
      )}

      {!comparingRaw && collision?.active && (
        <div
          role="alert"
          className="animate-hazard mx-auto mt-2 flex w-fit max-w-full items-center gap-2 rounded-xl bg-red-600/95 px-4 sm:px-5 py-2 sm:py-2.5 short:py-1.5 text-sm sm:text-lg short:text-sm font-bold tracking-wide text-white shadow-lg"
        >
          <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" />
          <span className="truncate">{t.closeBadge}</span>
          {collision.label && (
            <span className="text-red-100 font-medium text-xs sm:text-sm truncate">({collision.label})</span>
          )}
        </div>
      )}

      {!comparingRaw && !collision?.active && nearPothole && (
        <div
          role="alert"
          className="animate-hazard mx-auto mt-2 flex w-fit max-w-full items-center gap-2 rounded-xl bg-amber-500/95 px-3.5 sm:px-4 py-1.5 sm:py-2 short:py-1 text-xs sm:text-base short:text-sm font-bold text-slate-950 shadow-lg"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="truncate">{t.alertPothole}</span>
        </div>
      )}
    </header>
  );
}
