import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Download,
  Info,
  RotateCcw,
  SlidersHorizontal,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type { DownloadProgress, StoredModelMeta } from '../lib/ai/modelStore';
import type { Language, Translations } from '../lib/i18n';
import {
  exportSettingsJson,
  parseSettingsJson,
  useSettingsStore,
  type CvResolution,
  type DebugViewMode,
  type PresetId,
} from '../lib/settings';
import type { AlertKind } from '../lib/alerts';
import { ModelManager } from './ModelManager';
import { PWAInstallButton } from './PWAInstallButton';

export type SheetTab = 'filters' | 'potholes' | 'ai' | 'alerts' | 'about';

interface Props {
  open: boolean;
  onClose: () => void;
  t: Translations;
  language: Language;
  modelMeta: StoredModelMeta | null;
  aiStatus: 'idle' | 'loading' | 'ready' | 'error';
  aiBackend: 'webgpu' | 'wasm' | 'none';
  aiError: string | null;
  downloadingId: string | null;
  downloadProgress: DownloadProgress | null;
  onPickModelFile: (file: File) => void;
  onDownloadModel: (url: string, name: string, id: string, source: 'bundled' | 'download') => Promise<boolean>;
  onSaveModelToDevice: () => void;
  onClearModel: () => void;
  onTestAlert: (kind: AlertKind) => void;
  vendorCacheInfo: { cached: number; total: number } | null;
  onPrecacheVendor: () => void;
}

interface SliderRowProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (val: number) => void;
}

function SliderRow({ id, label, value, min, max, step, display, onChange }: SliderRowProps) {
  return (
    <div className="space-y-0.5">
      <div className="flex items-center justify-between text-xs text-slate-300">
        <label htmlFor={id}>{label}</label>
        <span className="tabular-nums font-semibold text-white">{display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="dd-slider"
      />
    </div>
  );
}

export function ControlSheet({
  open,
  onClose,
  t,
  language,
  modelMeta,
  aiStatus,
  aiBackend,
  aiError,
  downloadingId,
  downloadProgress,
  onPickModelFile,
  onDownloadModel,
  onSaveModelToDevice,
  onClearModel,
  onTestAlert,
  vendorCacheInfo,
  onPrecacheVendor,
}: Props) {
  const [tab, setTab] = useState<SheetTab>('filters');
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const filters = useSettingsStore((s) => s.filters);
  const pothole = useSettingsStore((s) => s.pothole);
  const ai = useSettingsStore((s) => s.ai);
  const alerts = useSettingsStore((s) => s.alerts);
  const applyPreset = useSettingsStore((s) => s.applyPreset);
  const updateFilters = useSettingsStore((s) => s.updateFilters);
  const updatePothole = useSettingsStore((s) => s.updatePothole);
  const updateAI = useSettingsStore((s) => s.updateAI);
  const updateAlerts = useSettingsStore((s) => s.updateAlerts);
  const setLanguage = useSettingsStore((s) => s.setLanguage);
  const setDisclaimerAccepted = useSettingsStore((s) => s.setDisclaimerAccepted);
  const resetDefaults = useSettingsStore((s) => s.resetDefaults);
  const importSettings = useSettingsStore((s) => s.importSettings);
  const toPersisted = useSettingsStore((s) => s.toPersisted);

  if (!open) return null;

  const isUrdu = language === 'ur';

  const handleExport = () => {
    const json = exportSettingsJson(toPersisted());
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dhunddrive-settings.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (file: File) => {
    const text = await file.text();
    const res = parseSettingsJson(text);
    if (res.ok) {
      importSettings(res.settings);
      setImportMsg({ ok: true, text: t.importSuccess });
    } else {
      setImportMsg({ ok: false, text: t.importFailed });
    }
  };

  const presets: { id: PresetId; label: string }[] = [
    { id: 'dhund', label: t.presetDhund },
    { id: 'dhuan', label: t.presetDhuan },
    { id: 'raat', label: t.presetRaat },
    { id: 'barish', label: t.presetBarish },
    { id: 'off', label: t.presetOff },
  ];

  const tabs: { id: SheetTab; label: string; icon: typeof SlidersHorizontal }[] = [
    { id: 'filters', label: t.tabFilters, icon: SlidersHorizontal },
    { id: 'potholes', label: t.tabPotholes, icon: AlertTriangle },
    { id: 'ai', label: t.tabAI, icon: Brain },
    { id: 'alerts', label: t.tabAlerts, icon: Volume2 },
    { id: 'about', label: t.tabAbout, icon: Info },
  ];

  return (
    <div
      dir={t.dir}
      className="fixed inset-0 z-40 flex items-end justify-center lg:items-stretch lg:justify-end bg-black/50 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={t.controls}
        className="flex max-h-[84dvh] short:max-h-[94dvh] w-full max-w-2xl lg:h-dvh lg:max-h-dvh lg:w-[440px] lg:max-w-full flex-col rounded-t-3xl lg:rounded-none border border-b-0 lg:border-y-0 lg:border-e-0 lg:border-s border-white/12 bg-[#131820]/96 backdrop-blur-xl shadow-2xl pb-safe lg:pt-safe"
      >
        {/* Drag handle & header */}
        <div className="shrink-0 px-4 sm:px-5 pt-2.5 sm:pt-3 pb-2 border-b border-white/10">
          <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-white/20 lg:hidden" aria-hidden="true" />
          <div className="flex items-center justify-between gap-4">
            <h2 className={`text-base font-bold text-white ${isUrdu ? 'font-urdu' : ''}`}>
              {t.controls}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Segmented 5-tab bar */}
          <div className="mt-2 grid grid-cols-5 gap-1 rounded-xl bg-[#0b0e13] p-1 border border-white/10" role="tablist">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 sm:px-1 text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate max-w-full">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable tab body */}
        <div className="dd-scroll flex-1 overflow-y-auto px-4 sm:px-5 py-4">
          {tab === 'filters' && (
            <div className="space-y-4">
              {/* Weather presets */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-400">{t.presets}</div>
                <div className="grid grid-cols-2 min-[420px]:grid-cols-3 sm:grid-cols-5 lg:grid-cols-3 gap-1.5">
                  {presets.map((p) => {
                    const active = !filters.autoMode && filters.preset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPreset(p.id)}
                        className={`min-h-[44px] rounded-xl px-2.5 py-2 text-xs font-semibold leading-tight text-center transition-colors cursor-pointer border ${
                          active
                            ? 'bg-amber-500 border-amber-500 text-slate-950'
                            : 'bg-[#0b0e13] border-white/10 text-slate-200 hover:border-white/25'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Auto haze tuning toggle */}
              <label className="flex min-h-[48px] items-start justify-between gap-4 rounded-xl bg-[#0b0e13] border border-white/10 p-3.5 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-white">{t.autoMode}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{t.autoModeDesc}</div>
                </div>
                <input
                  type="checkbox"
                  checked={filters.autoMode}
                  onChange={(e) => updateFilters({ autoMode: e.target.checked })}
                  className="mt-1 h-5 w-5 shrink-0 accent-amber-500 cursor-pointer"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-x-6 gap-y-2">
                <SliderRow
                  id="f-dehaze"
                  label={t.dehazeStrength}
                  min={0}
                  max={0.95}
                  step={0.01}
                  value={filters.dehazeStrength}
                  display={`${Math.round(filters.dehazeStrength * 100)}%`}
                  onChange={(v) => updateFilters({ dehazeStrength: v, autoMode: false })}
                />
                <SliderRow
                  id="f-clahe"
                  label={t.claheLocal}
                  min={0}
                  max={1}
                  step={0.01}
                  value={filters.claheLocal}
                  display={`${Math.round(filters.claheLocal * 100)}%`}
                  onChange={(v) => updateFilters({ claheLocal: v, autoMode: false })}
                />
                <SliderRow
                  id="f-halo"
                  label={t.haloRefine}
                  min={0}
                  max={1}
                  step={0.01}
                  value={filters.haloRefine}
                  display={`${Math.round(filters.haloRefine * 100)}%`}
                  onChange={(v) => updateFilters({ haloRefine: v })}
                />
                <SliderRow
                  id="f-contrast"
                  label={t.contrast}
                  min={0.5}
                  max={2}
                  step={0.02}
                  value={filters.contrast}
                  display={filters.contrast.toFixed(2)}
                  onChange={(v) => updateFilters({ contrast: v, autoMode: false })}
                />
                <SliderRow
                  id="f-brightness"
                  label={t.brightness}
                  min={-0.4}
                  max={0.4}
                  step={0.01}
                  value={filters.brightness}
                  display={filters.brightness >= 0 ? `+${filters.brightness.toFixed(2)}` : filters.brightness.toFixed(2)}
                  onChange={(v) => updateFilters({ brightness: v })}
                />
                <SliderRow
                  id="f-gamma"
                  label={t.gamma}
                  min={0.5}
                  max={1.8}
                  step={0.02}
                  value={filters.gamma}
                  display={filters.gamma.toFixed(2)}
                  onChange={(v) => updateFilters({ gamma: v })}
                />
                <SliderRow
                  id="f-sat"
                  label={t.saturation}
                  min={0}
                  max={2}
                  step={0.02}
                  value={filters.saturation}
                  display={filters.saturation.toFixed(2)}
                  onChange={(v) => updateFilters({ saturation: v })}
                />
                <SliderRow
                  id="f-sharpen"
                  label={t.sharpen}
                  min={0}
                  max={1.5}
                  step={0.02}
                  value={filters.sharpen}
                  display={filters.sharpen.toFixed(2)}
                  onChange={(v) => updateFilters({ sharpen: v, autoMode: false })}
                />
                <SliderRow
                  id="f-tint"
                  label={t.fogLampTint}
                  min={0}
                  max={1}
                  step={0.01}
                  value={filters.fogLampTint}
                  display={`${Math.round(filters.fogLampTint * 100)}%`}
                  onChange={(v) => updateFilters({ fogLampTint: v })}
                />
                <SliderRow
                  id="f-night"
                  label={t.nightSmokeBoost}
                  min={0}
                  max={1}
                  step={0.01}
                  value={filters.nightSmokeBoost}
                  display={`${Math.round(filters.nightSmokeBoost * 100)}%`}
                  onChange={(v) => updateFilters({ nightSmokeBoost: v })}
                />
              </div>
            </div>
          )}

          {tab === 'potholes' && (
            <div className="space-y-4">
              <label className="flex min-h-[48px] items-center justify-between gap-4 border-b border-white/10 pb-3 cursor-pointer">
                <span className="text-sm font-medium text-white">{t.potholeEnable}</span>
                <input
                  type="checkbox"
                  checked={pothole.enabled}
                  onChange={(e) => updatePothole({ enabled: e.target.checked })}
                  className="h-5 w-5 accent-amber-500 cursor-pointer"
                />
              </label>

              <p className="text-xs leading-relaxed text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-xl p-3">
                {t.potholeNote}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-x-6 gap-y-2">
                <SliderRow
                  id="p-sens"
                  label={t.sensitivity}
                  min={0}
                  max={1}
                  step={0.02}
                  value={pothole.sensitivity}
                  display={`${Math.round(pothole.sensitivity * 100)}%`}
                  onChange={(v) => updatePothole({ sensitivity: v })}
                />
                <SliderRow
                  id="p-horizon"
                  label={t.horizonHeight}
                  min={0.35}
                  max={0.72}
                  step={0.01}
                  value={pothole.horizonHeight}
                  display={`${Math.round((1 - pothole.horizonHeight) * 100)}%`}
                  onChange={(v) => updatePothole({ horizonHeight: v })}
                />
                <SliderRow
                  id="p-width"
                  label={t.roadWidth}
                  min={0.55}
                  max={1}
                  step={0.01}
                  value={pothole.roadWidth}
                  display={`${Math.round(pothole.roadWidth * 100)}%`}
                  onChange={(v) => updatePothole({ roadWidth: v })}
                />
                <SliderRow
                  id="p-confirm"
                  label={t.confirmFrames}
                  min={2}
                  max={5}
                  step={1}
                  value={pothole.confirmN}
                  display={`${pothole.confirmN}/${pothole.confirmM}`}
                  onChange={(v) => updatePothole({ confirmN: Math.round(v) })}
                />
              </div>

              {/* CV resolution selector */}
              <div className="space-y-2">
                <div className="text-xs text-slate-300">{t.cvResolution}</div>
                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#0b0e13] p-1 border border-white/10">
                  {(['240x135', '320x180', '480x270'] as CvResolution[]).map((res) => (
                    <button
                      key={res}
                      type="button"
                      onClick={() => updatePothole({ cvResolution: res })}
                      className={`min-h-[42px] rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                        pothole.cvResolution === res
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {res}
                    </button>
                  ))}
                </div>
              </div>

              {/* Debug view selector */}
              <div className="space-y-2">
                <div className="text-xs text-slate-300">{t.debugView}</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5 rounded-xl bg-[#0b0e13] p-1 border border-white/10">
                  {(
                    [
                      ['off', t.debugOff],
                      ['contours', t.debugComposite],
                      ['darkness', t.debugDarkness],
                      ['edges', t.debugEdges],
                    ] as [DebugViewMode, string][]
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => updatePothole({ debugView: mode })}
                      className={`min-h-[42px] rounded-lg px-2 py-1.5 text-[11px] font-semibold leading-tight text-center transition-colors cursor-pointer ${
                        pothole.debugView === mode
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex min-h-[48px] items-center justify-between gap-4 border-t border-white/10 pt-3 cursor-pointer">
                <span className="text-sm text-slate-200">{t.rejectManholes}</span>
                <input
                  type="checkbox"
                  checked={pothole.rejectManholes}
                  onChange={(e) => updatePothole({ rejectManholes: e.target.checked })}
                  className="h-5 w-5 accent-amber-500 cursor-pointer"
                />
              </label>
            </div>
          )}

          {tab === 'ai' && (
            <ModelManager
              t={t}
              ai={ai}
              onUpdateAI={updateAI}
              modelMeta={modelMeta}
              aiStatus={aiStatus}
              aiBackend={aiBackend}
              aiError={aiError}
              downloadingId={downloadingId}
              downloadProgress={downloadProgress}
              onPickFile={onPickModelFile}
              onDownloadModel={onDownloadModel}
              onSaveModelToDevice={onSaveModelToDevice}
              onClearModel={onClearModel}
            />
          )}

          {tab === 'alerts' && (
            <div className="space-y-4">
              <label className="flex min-h-[48px] items-center justify-between gap-4 border-b border-white/10 pb-3 cursor-pointer">
                <span className="text-sm font-medium text-white">{t.alertsMute}</span>
                <input
                  type="checkbox"
                  checked={alerts.muted}
                  onChange={(e) => updateAlerts({ muted: e.target.checked })}
                  className="h-5 w-5 accent-amber-500 cursor-pointer"
                />
              </label>

              <SliderRow
                id="a-vol"
                label={t.alertsVolume}
                min={0}
                max={1}
                step={0.05}
                value={alerts.volume}
                display={`${Math.round(alerts.volume * 100)}%`}
                onChange={(v) => updateAlerts({ volume: v })}
              />

              <SliderRow
                id="a-cd"
                label={t.alertsCooldown}
                min={500}
                max={5000}
                step={250}
                value={alerts.cooldownMs}
                display={`${(alerts.cooldownMs / 1000).toFixed(2)}s`}
                onChange={(v) => updateAlerts({ cooldownMs: v })}
              />

              <div className="space-y-1 border-t border-white/10 pt-3">
                {[
                  { key: 'beepEnabled', label: t.alertsBeep, val: alerts.beepEnabled },
                  { key: 'speechEnabled', label: t.alertsSpeech, val: alerts.speechEnabled },
                  { key: 'vibrateEnabled', label: t.alertsVibrate, val: alerts.vibrateEnabled },
                  { key: 'hazeWarningEnabled', label: t.alertsHazeWarn, val: alerts.hazeWarningEnabled },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex min-h-[46px] items-center justify-between gap-4 cursor-pointer"
                  >
                    <span className="text-sm text-slate-200">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={item.val}
                      onChange={(e) =>
                        updateAlerts({ [item.key]: e.target.checked } as Partial<typeof alerts>)
                      }
                      className="h-5 w-5 accent-amber-500 cursor-pointer"
                    />
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2 border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => onTestAlert('pothole')}
                  className="min-h-[46px] rounded-xl border border-amber-500/40 bg-amber-500/15 px-2.5 py-2 text-xs font-semibold leading-tight text-center text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                >
                  {t.alertsTestPothole}
                </button>
                <button
                  type="button"
                  onClick={() => onTestAlert('vehicle')}
                  className="min-h-[46px] rounded-xl border border-red-500/40 bg-red-500/15 px-2.5 py-2 text-xs font-semibold leading-tight text-center text-red-200 hover:bg-red-500/25 cursor-pointer"
                >
                  {t.alertsTestObject}
                </button>
                <button
                  type="button"
                  onClick={() => onTestAlert('haze')}
                  className="min-h-[46px] rounded-xl border border-sky-500/40 bg-sky-500/15 px-2.5 py-2 text-xs font-semibold leading-tight text-center text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                >
                  {t.alertsTestHaze}
                </button>
              </div>
            </div>
          )}

          {tab === 'about' && (
            <div className="space-y-5">
              {/* Language switcher */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-400">{t.language}</div>
                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#0b0e13] p-1 border border-white/10">
                  {(
                    [
                      ['en', 'English'],
                      ['ro', 'Roman Urdu'],
                      ['ur', 'اردو'],
                    ] as [Language, string][]
                  ).map(([code, label]) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setLanguage(code)}
                      className={`min-h-[44px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        language === code
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-sm leading-relaxed text-slate-300">{t.aboutSummary}</p>
              <p className="text-xs leading-relaxed text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-xl p-3">
                {t.aboutHeuristic}
              </p>

              {/* Offline cache status */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#0b0e13] border border-white/10 p-3.5">
                <div className="text-xs text-slate-300 tabular-nums">
                  {t.cacheVendorStatus}:{' '}
                  <strong className="text-white">
                    {vendorCacheInfo ? `${vendorCacheInfo.cached}/${vendorCacheInfo.total}` : '—'}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={onPrecacheVendor}
                  className="min-h-[40px] rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-medium text-slate-100 hover:bg-white/10 cursor-pointer"
                >
                  {t.precacheNow}
                </button>
              </div>

              {/* Install PWA button if applicable */}
              <PWAInstallButton t={t} compact />

              {/* Known browser limits */}
              <div className="space-y-2 border-t border-white/10 pt-4">
                <h3 className="text-xs font-semibold text-slate-200">{t.aboutLimitsTitle}</h3>
                <ul className="space-y-1.5 text-xs text-slate-400 leading-relaxed">
                  {t.aboutLimits.map((lim, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1 w-1 rounded-full bg-slate-500 shrink-0" aria-hidden="true" />
                      <span>{lim}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Export / Import / Reset */}
              <div className="space-y-2 border-t border-white/10 pt-4">
                <p className="text-xs text-slate-400">{t.exportNote}</p>
                {importMsg && (
                  <p className={`text-xs ${importMsg.ok ? 'text-emerald-400' : 'text-red-400'}`}>
                    {importMsg.text}
                  </p>
                )}
                <input
                  ref={importRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportFile(f);
                    e.target.value = '';
                  }}
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExport}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-slate-100 hover:bg-white/10 cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    <span>{t.exportSettings}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => importRef.current?.click()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-slate-100 hover:bg-white/10 cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                    <span>{t.importSettings}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetDefaults(true);
                      setImportMsg(null);
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 text-xs font-semibold text-red-200 hover:bg-red-500/20 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>{t.resetDefaults}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDisclaimerAccepted(false);
                    onClose();
                  }}
                  className="mt-2 min-h-[40px] text-xs font-medium text-amber-400 hover:text-amber-300 underline underline-offset-4 cursor-pointer"
                >
                  {t.reopenDisclaimer}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
