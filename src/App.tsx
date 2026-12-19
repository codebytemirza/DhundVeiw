import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bug,
  Camera,
  Eye,
  Film,
  Pause,
  Play,
  SlidersHorizontal,
  Square,
  Sparkles,
} from 'lucide-react';
import { CameraStage, type FeedMode, type TelemetryUpdate } from './components/CameraStage';
import { ControlSheet } from './components/ControlSheet';
import { DisclaimerGate } from './components/DisclaimerGate';
import { Hud } from './components/Hud';
import { PWAInstallButton } from './components/PWAInstallButton';
import { alertEngine, type AlertKind } from './lib/alerts';
import {
  clearModelFromIDB,
  downloadModelFromUrl,
  loadModelBytesFromIDB,
  loadModelMetaFromIDB,
  saveModelToIDB,
  triggerBrowserFileDownload,
  type DownloadProgress,
  type StoredModelMeta,
} from './lib/ai/modelStore';
import { STRINGS } from './lib/i18n';
import { useSettingsStore } from './lib/settings';
import { useOnlineStatus } from './lib/usePWAInstall';

export default function App() {
  const hydrated = useSettingsStore((s) => s.hydrated);
  const hydrateFromStorage = useSettingsStore((s) => s.hydrateFromStorage);
  const language = useSettingsStore((s) => s.language);
  const disclaimerAccepted = useSettingsStore((s) => s.disclaimerAccepted);
  const setLanguage = useSettingsStore((s) => s.setLanguage);
  const setDisclaimerAccepted = useSettingsStore((s) => s.setDisclaimerAccepted);
  const filters = useSettingsStore((s) => s.filters);
  const pothole = useSettingsStore((s) => s.pothole);
  const ai = useSettingsStore((s) => s.ai);
  const alerts = useSettingsStore((s) => s.alerts);
  const updatePothole = useSettingsStore((s) => s.updatePothole);

  const isOnline = useOnlineStatus();
  const t = STRINGS[language];

  const [mode, setMode] = useState<FeedMode>('idle');
  const [videoFileUrl, setVideoFileUrl] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [comparingRaw, setComparingRaw] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [telemetry, setTelemetry] = useState<TelemetryUpdate>({
    fps: 0,
    hazeBand: 'low',
    hazeScore: 0,
    potholeCount: 0,
    nearPothole: false,
    collision: null,
    perfMode: false,
  });

  // Workers state
  const cvWorkerRef = useRef<Worker | null>(null);
  const [cvStatus, setCvStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const yoloWorkerRef = useRef<Worker | null>(null);
  const [aiStatus, setAiStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [aiBackend, setAiBackend] = useState<'webgpu' | 'wasm' | 'none'>('none');
  const [aiError, setAiError] = useState<string | null>(null);
  const [modelMeta, setModelMeta] = useState<StoredModelMeta | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [vendorCacheInfo, setVendorCacheInfo] = useState<{ cached: number; total: number } | null>(null);

  const videoInputRef = useRef<HTMLInputElement>(null);

  // Refs for alert callbacks so CameraStage callbacks stay stable
  const alertsRef = useRef(alerts);
  const langRef = useRef(language);
  alertsRef.current = alerts;
  langRef.current = language;

  // Hydrate settings & check ?autostart=1
  useEffect(() => {
    hydrateFromStorage();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        setDisclaimerAccepted(true);
        if (params.get('mode') === 'test') {
          setMode('test');
        }
      }
    }
  }, [hydrateFromStorage, setDisclaimerAccepted]);

  // Register offline Service Worker
  const queryVendorCache = useCallback(() => {
    if (!('serviceWorker' in navigator)) return;
    const sw = navigator.serviceWorker.controller;
    if (!sw) return;
    const channel = new MessageChannel();
    channel.port1.onmessage = (ev) => {
      if (ev.data && typeof ev.data.vendorCached === 'number') {
        setVendorCacheInfo({ cached: ev.data.vendorCached, total: ev.data.vendorTotal });
      }
    };
    sw.postMessage({ type: 'CACHE_VENDOR_STATUS' }, [channel.port2]);
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then(() => {
        setTimeout(queryVendorCache, 1200);
      })
      .catch(() => {
        // Ignore SW errors in restricted preview sandboxes
      });
  }, [queryVendorCache]);

  const handlePrecacheVendor = useCallback(() => {
    const sw = navigator.serviceWorker?.controller;
    if (!sw) return;
    const channel = new MessageChannel();
    channel.port1.onmessage = () => queryVendorCache();
    sw.postMessage({ type: 'PRECACHE_VENDOR' }, [channel.port2]);
  }, [queryVendorCache]);

  // Initialize OpenCV worker lazily once user starts a feed
  useEffect(() => {
    if (mode === 'idle' || cvWorkerRef.current) return;
    try {
      const worker = new Worker(new URL('./lib/cv/worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (ev) => {
        const msg = ev.data;
        if (msg?.type === 'status') {
          setCvStatus(msg.status);
        }
      };
      worker.postMessage({ type: 'init' });
      cvWorkerRef.current = worker;
    } catch {
      setCvStatus('error');
    }
  }, [mode]);

  // Initialize YOLO worker & auto-load stored IndexedDB model
  const ensureYoloWorker = useCallback(() => {
    if (yoloWorkerRef.current) return yoloWorkerRef.current;
    const worker = new Worker(new URL('./lib/ai/yolo.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (ev) => {
      const msg = ev.data;
      if (msg?.type === 'status') {
        setAiStatus(msg.status);
        setAiBackend(msg.backend || 'none');
        if (msg.error) setAiError(msg.error);
        else setAiError(null);
      }
    };
    yoloWorkerRef.current = worker;
    return worker;
  }, []);

  const handleDownloadModel = useCallback(
    async (
      url: string,
      name: string,
      id: string,
      source: 'bundled' | 'download',
    ): Promise<boolean> => {
      try {
        setDownloadingId(id);
        setDownloadProgress({ loadedBytes: 0, totalBytes: 0, percent: 0 });
        setAiError(null);
        const bytes = await downloadModelFromUrl(url, (p) => {
          setDownloadProgress(p);
        });
        const meta = await saveModelToIDB(bytes, name, source, url);
        setModelMeta(meta);
        setDownloadingId(null);
        setDownloadProgress(null);
        setAiStatus('loading');
        const worker = ensureYoloWorker();
        const copy = bytes.slice(0);
        worker.postMessage({ type: 'load', buffer: copy }, [copy]);
        return true;
      } catch (err) {
        setDownloadingId(null);
        setDownloadProgress(null);
        setAiStatus('error');
        setAiError(err instanceof Error ? err.message : 'Failed to download model');
        return false;
      }
    },
    [ensureYoloWorker],
  );

  const handleSaveModelToDevice = useCallback(async () => {
    const bytes = await loadModelBytesFromIDB();
    if (bytes) {
      triggerBrowserFileDownload(bytes, modelMeta?.name || 'yolo26n.onnx');
      return;
    }
    // Fallback: trigger direct download of built-in /model.onnx
    const a = document.createElement('a');
    a.href = '/model.onnx';
    a.download = 'yolo26n.onnx';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [modelMeta]);

  useEffect(() => {
    void (async () => {
      const meta = await loadModelMetaFromIDB();
      if (meta) {
        setModelMeta(meta);
        const bytes = await loadModelBytesFromIDB();
        if (bytes) {
          const worker = ensureYoloWorker();
          const copy = bytes.slice(0);
          worker.postMessage({ type: 'load', buffer: copy }, [copy]);
          return;
        }
      }
      // First run with no stored model: auto-load built-in /model.onnx (YOLO26n 9.4 MB)
      try {
        const dismissed = window.localStorage.getItem('dhunddrive:model-cleared') === '1';
        if (!dismissed) {
          const head = await fetch('/model.onnx', { method: 'HEAD' });
          if (head.ok) {
            await handleDownloadModel('/model.onnx', 'yolo26n.onnx', 'yolo26n-bundled', 'bundled');
          }
        }
      } catch {
        // Offline with empty IndexedDB — app continues working with filters + OpenCV potholes
      }
    })();
  }, [ensureYoloWorker, handleDownloadModel]);

  // Cleanup workers & object URLs on unmount
  useEffect(() => {
    return () => {
      cvWorkerRef.current?.terminate();
      yoloWorkerRef.current?.terminate();
      alertEngine.dispose();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (videoFileUrl) URL.revokeObjectURL(videoFileUrl);
    };
  }, [videoFileUrl]);

  const handlePickModelFile = useCallback(
    async (file: File) => {
      try {
        try {
          window.localStorage.removeItem('dhunddrive:model-cleared');
        } catch {
          // ignore
        }
        setAiStatus('loading');
        setAiError(null);
        const bytes = await file.arrayBuffer();
        const meta = await saveModelToIDB(bytes, file.name, 'upload');
        setModelMeta(meta);
        const worker = ensureYoloWorker();
        const copy = bytes.slice(0);
        worker.postMessage({ type: 'load', buffer: copy }, [copy]);
      } catch (err) {
        setAiStatus('error');
        setAiError(err instanceof Error ? err.message : 'Failed to store ONNX model');
      }
    },
    [ensureYoloWorker],
  );

  const handleClearModel = useCallback(async () => {
    try {
      window.localStorage.setItem('dhunddrive:model-cleared', '1');
    } catch {
      // ignore
    }
    await clearModelFromIDB();
    setModelMeta(null);
    setAiError(null);
    setAiBackend('none');
    setAiStatus('idle');
    yoloWorkerRef.current?.postMessage({ type: 'unload' });
  }, []);

  const handleStartCamera = () => {
    alertEngine.unlockAudio();
    setCameraError(null);
    setPaused(false);
    setMode('camera');
  };

  const handleVideoFile = (file: File) => {
    alertEngine.unlockAudio();
    setCameraError(null);
    if (videoFileUrl) URL.revokeObjectURL(videoFileUrl);
    const url = URL.createObjectURL(file);
    setVideoFileUrl(url);
    setPaused(false);
    setMode('video');
  };

  const handleStartTestScene = () => {
    alertEngine.unlockAudio();
    setCameraError(null);
    setPaused(false);
    setMode('test');
  };

  const handleStop = () => {
    setMode('idle');
    setPaused(false);
    setComparingRaw(false);
    setTelemetry({
      fps: 0,
      hazeBand: 'low',
      hazeScore: 0,
      potholeCount: 0,
      nearPothole: false,
      collision: null,
      perfMode: false,
    });
  };

  const handleCameraError = useCallback(
    (kind: 'denied' | 'notfound' | 'other') => {
      setMode('idle');
      if (kind === 'denied') setCameraError(STRINGS[langRef.current].cameraDenied);
      else if (kind === 'notfound') setCameraError(STRINGS[langRef.current].cameraNotFound);
      else setCameraError(STRINGS[langRef.current].cameraError);
    },
    [],
  );

  const handlePotholeAlert = useCallback(() => {
    alertEngine.trigger('pothole', alertsRef.current, langRef.current, { minStreak: 2 });
  }, []);

  const handleCollisionAlert = useCallback(() => {
    alertEngine.trigger('vehicle', alertsRef.current, langRef.current, { minStreak: 2 });
  }, []);

  const handleHazeAlert = useCallback(() => {
    alertEngine.trigger('haze', alertsRef.current, langRef.current, { minStreak: 4 });
  }, []);

  const handleTestAlert = useCallback((kind: AlertKind) => {
    alertEngine.unlockAudio();
    alertEngine.trigger(kind, { ...alertsRef.current, muted: false }, langRef.current, {
      force: true,
    });
  }, []);

  const handleTelemetry = useCallback((data: TelemetryUpdate) => {
    setTelemetry(data);
  }, []);

  if (!hydrated) {
    return <div className="h-dvh w-full bg-[#0b0e13]" />;
  }

  const isUrdu = language === 'ur';

  return (
    <main
      dir={t.dir}
      data-state={mode}
      className="relative h-dvh w-full overflow-hidden bg-[#0b0e13] text-slate-100"
    >
      {/* Hidden local video file picker for Test Mode */}
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleVideoFile(f);
          e.target.value = '';
        }}
      />

      {/* Fullscreen camera/WebGL/overlay stage */}
      {mode !== 'idle' && (
        <>
          <CameraStage
            mode={mode}
            videoFileUrl={videoFileUrl}
            paused={paused}
            comparingRaw={comparingRaw}
            filters={filters}
            pothole={pothole}
            ai={ai}
            t={t}
            cvWorker={cvWorkerRef.current}
            cvReady={cvStatus === 'ready'}
            yoloWorker={yoloWorkerRef.current}
            yoloReady={aiStatus === 'ready'}
            onTelemetry={handleTelemetry}
            onCameraError={handleCameraError}
            onPotholeAlert={handlePotholeAlert}
            onCollisionAlert={handleCollisionAlert}
            onHazeAlert={handleHazeAlert}
          />

          <Hud
            t={t}
            fps={telemetry.fps}
            hazeBand={telemetry.hazeBand}
            aiBackend={aiBackend}
            potholeCount={telemetry.potholeCount}
            cvStatus={cvStatus}
            perfMode={telemetry.perfMode}
            isOffline={!isOnline}
            comparingRaw={comparingRaw}
            isTestPattern={mode === 'test'}
            collision={telemetry.collision}
            nearPothole={telemetry.nearPothole}
            dir={t.dir}
          />

          {/* Compact bottom thumb-zone action bar */}
          <nav
            aria-label="Drive controls"
            className="fixed bottom-0 left-0 right-0 z-20 pb-safe px-safe pointer-events-none"
          >
            <div className="pointer-events-auto mx-auto flex max-w-xl items-center justify-between gap-1.5 sm:gap-2 rounded-2xl bg-[#0b0e13]/85 backdrop-blur-md border border-white/12 p-1.5 sm:p-2 short:p-1 shadow-2xl overflow-hidden">
              {/* Press-and-hold Raw Compare */}
              <button
                type="button"
                onPointerDown={() => setComparingRaw(true)}
                onPointerUp={() => setComparingRaw(false)}
                onPointerLeave={() => setComparingRaw(false)}
                onPointerCancel={() => setComparingRaw(false)}
                className={`inline-flex min-h-[42px] sm:min-h-[46px] short:min-h-[40px] min-w-0 flex-1 items-center justify-center gap-1 sm:gap-1.5 rounded-xl px-2 sm:px-3 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  comparingRaw
                    ? 'bg-white text-slate-950'
                    : 'bg-white/10 text-slate-100 hover:bg-white/15'
                }`}
              >
                <Eye className="h-4 w-4 shrink-0" />
                <span className="truncate">{t.compare}</span>
              </button>

              {/* Quick Debug overlay cycle */}
              <button
                type="button"
                onClick={() =>
                  updatePothole({
                    debugView: pothole.debugView === 'off' ? 'contours' : 'off',
                  })
                }
                aria-label={t.debugView}
                className={`inline-flex min-h-[42px] min-w-[42px] sm:min-h-[46px] sm:min-w-[46px] short:min-h-[40px] short:min-w-[40px] shrink-0 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                  pothole.debugView !== 'off'
                    ? 'bg-sky-500/25 text-sky-300 border border-sky-400/40'
                    : 'bg-white/10 text-slate-200 hover:bg-white/15'
                }`}
              >
                <Bug className="h-4 w-4" />
              </button>

              {/* Pause / Resume */}
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? t.resume : t.pause}
                className="inline-flex min-h-[42px] min-w-[42px] sm:min-h-[46px] sm:min-w-[46px] short:min-h-[40px] short:min-w-[40px] shrink-0 items-center justify-center rounded-xl bg-white/10 text-slate-100 hover:bg-white/15 cursor-pointer"
              >
                {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>

              {/* Stop feed */}
              <button
                type="button"
                onClick={handleStop}
                aria-label={t.stopFeed}
                className="inline-flex min-h-[42px] min-w-[42px] sm:min-h-[46px] sm:min-w-[46px] short:min-h-[40px] short:min-w-[40px] shrink-0 items-center justify-center rounded-xl bg-red-500/20 text-red-300 hover:bg-red-500/30 cursor-pointer"
              >
                <Square className="h-4 w-4" />
              </button>

              {/* Open Controls bottom sheet / desktop drawer */}
              <button
                type="button"
                onClick={() => setSheetOpen(true)}
                className="inline-flex min-h-[42px] sm:min-h-[46px] short:min-h-[40px] min-w-0 flex-1 items-center justify-center gap-1 sm:gap-1.5 rounded-xl bg-amber-500 px-2 sm:px-3 text-xs sm:text-sm font-bold text-slate-950 hover:bg-amber-400 whitespace-nowrap cursor-pointer"
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0" />
                <span className="truncate">{t.controls}</span>
              </button>
            </div>
          </nav>
        </>
      )}

      {/* Ready / Start screen */}
      {mode === 'idle' && (
        <div className="flex h-full w-full flex-col justify-between px-safe py-safe overflow-y-auto">
          {/* Minimal 3-zone top bar */}
          <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 sm:gap-4 py-1.5 sm:py-2 short:py-0.5">
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <img
                src="/icons/icon.svg"
                alt=""
                className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg"
                width={32}
                height={32}
              />
              <span className="font-display text-lg sm:text-xl font-bold tracking-wide text-white whitespace-nowrap">
                {t.appName}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <div
                className="flex items-center gap-0.5 rounded-lg bg-[#131820] p-1 border border-white/10"
                role="group"
                aria-label={t.language}
              >
                {(['en', 'ro', 'ur'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLanguage(code)}
                    className={`min-h-[34px] sm:min-h-[36px] px-2 sm:px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      language === code
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {code === 'en' ? 'EN' : code === 'ro' ? 'Roman' : 'اردو'}
                  </button>
                ))}
              </div>
              <PWAInstallButton t={t} compact />
            </div>
          </header>

          {/* Main hero launcher — stacks on portrait, splits 2-column on short landscape */}
          <section className="mx-auto my-auto flex w-full max-w-2xl short:max-w-4xl flex-col short:grid short:grid-cols-[1.05fr_0.95fr] short:gap-8 items-center text-center short:text-start py-6 sm:py-8 short:py-2">
            <div className="flex flex-col items-center short:items-start min-w-0">
              <h1
                className={`font-display text-3xl min-[400px]:text-4xl sm:text-6xl short:text-3xl md:short:text-4xl font-bold tracking-tight text-white [text-wrap:balance] leading-[1.08] ${
                  isUrdu ? 'font-urdu text-2xl min-[400px]:text-3xl sm:text-5xl short:text-2xl' : ''
                }`}
              >
                {t.tagline}
              </h1>

              <p
                className={`mt-3 sm:mt-4 short:mt-2 max-w-lg text-sm sm:text-base short:text-xs text-slate-400 ${
                  isUrdu ? 'font-urdu' : ''
                }`}
              >
                {t.cameraHint}
              </p>

              {/* Quiet unboxed capability summary — shown below headline on short landscape */}
              <div className="hidden short:flex mt-4 flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-400">
                <span>WebGL Dehaze</span>
                <span aria-hidden="true">·</span>
                <span>OpenCV Pothole CV</span>
                <span aria-hidden="true">·</span>
                <span>YOLO26 ONNX</span>
                <span aria-hidden="true">·</span>
                <span>{!isOnline ? t.offlineBanner : t.offlineReady}</span>
              </div>

              {cameraError && (
                <div
                  role="alert"
                  className="mt-4 w-full rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-200"
                >
                  {cameraError}
                </div>
              )}
            </div>

            <div className="mt-7 sm:mt-8 short:mt-0 flex w-full max-w-md flex-col gap-3 short:gap-2.5">
              <button
                type="button"
                onClick={handleStartCamera}
                className="inline-flex min-h-[54px] sm:min-h-[56px] short:min-h-[50px] w-full items-center justify-center gap-2.5 sm:gap-3 rounded-2xl bg-amber-500 px-5 text-[15px] sm:text-base font-bold text-slate-950 shadow-lg transition-colors hover:bg-amber-400 active:bg-amber-600 leading-tight text-center cursor-pointer"
              >
                <Camera className="h-5 w-5 shrink-0" />
                <span>{t.startCamera}</span>
              </button>

              <div className="grid grid-cols-1 min-[440px]:grid-cols-2 gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  className="inline-flex min-h-[48px] sm:min-h-[50px] short:min-h-[46px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#131820] px-3.5 py-2 text-sm short:text-xs font-semibold text-slate-100 transition-colors hover:bg-[#1a212c] leading-tight text-center cursor-pointer"
                >
                  <Film className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>{t.loadVideo}</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartTestScene}
                  className="inline-flex min-h-[48px] sm:min-h-[50px] short:min-h-[46px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#131820] px-3.5 py-2 text-sm short:text-xs font-semibold text-slate-100 transition-colors hover:bg-[#1a212c] leading-tight text-center cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 shrink-0 text-sky-400" />
                  <span>{t.runTestScene}</span>
                </button>
              </div>
            </div>

            {/* Quiet unboxed capability summary — portrait & desktop */}
            <div className="short:hidden mt-7 sm:mt-8 flex flex-wrap items-center justify-center gap-x-2.5 sm:gap-x-3 gap-y-1 text-[11px] sm:text-xs text-slate-400 px-2">
              <span>WebGL Dark Channel Prior</span>
              <span aria-hidden="true">·</span>
              <span>OpenCV.js Classical Pothole CV</span>
              <span aria-hidden="true">·</span>
              <span>Optional YOLO26 ONNX</span>
              <span aria-hidden="true">·</span>
              <span>{!isOnline ? t.offlineBanner : t.offlineReady}</span>
            </div>
          </section>

          <footer className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 py-1.5 sm:py-2 short:py-0.5 text-xs text-slate-500">
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              className="min-h-[40px] short:min-h-[34px] inline-flex items-center gap-1.5 text-slate-400 hover:text-white cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{t.controls}</span>
            </button>
            <button
              type="button"
              onClick={() => setDisclaimerAccepted(false)}
              className="min-h-[40px] short:min-h-[34px] text-slate-400 hover:text-amber-300 cursor-pointer"
            >
              {t.reopenDisclaimer}
            </button>
          </footer>
        </div>
      )}

      {/* Collapsible bottom settings sheet */}
      <ControlSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        t={t}
        language={language}
        modelMeta={modelMeta}
        aiStatus={aiStatus}
        aiBackend={aiBackend}
        aiError={aiError}
        downloadingId={downloadingId}
        downloadProgress={downloadProgress}
        onPickModelFile={(f) => void handlePickModelFile(f)}
        onDownloadModel={async (url, name, id, source) => {
          try {
            window.localStorage.removeItem('dhunddrive:model-cleared');
          } catch {
            // ignore
          }
          return handleDownloadModel(url, name, id, source);
        }}
        onSaveModelToDevice={() => void handleSaveModelToDevice()}
        onClearModel={() => void handleClearModel()}
        onTestAlert={handleTestAlert}
        vendorCacheInfo={vendorCacheInfo}
        onPrecacheVendor={handlePrecacheVendor}
      />

      {/* First-launch mandatory Safety DisclaimerGate */}
      {!disclaimerAccepted && (
        <DisclaimerGate
          language={language}
          onLanguageChange={setLanguage}
          onAccept={() => {
            alertEngine.unlockAudio();
            setDisclaimerAccepted(true);
          }}
        />
      )}
    </main>
  );
}
