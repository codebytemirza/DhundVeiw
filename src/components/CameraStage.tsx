import { useEffect, useRef } from 'react';
import type { CollisionAdvisory, YoloDetection } from '../lib/ai/yoloParse';
import { buildRoadRoi, getRoiPolygon, type ConfirmedPothole, type PotholeCandidate } from '../lib/cv/pothole';
import { DehazePipeline } from '../lib/gl/dehaze';
import {
  computeAutoFilterTargets,
  estimateHazeFromRGBA,
  smoothAirlight,
  type HazeBand,
} from '../lib/haze';
import { cvResolutionDims, type AISettings, type FilterSettings, type PotholeSettings } from '../lib/settings';
import { SyntheticFogScene } from '../lib/testScene';
import type { Translations } from '../lib/i18n';

export type FeedMode = 'idle' | 'camera' | 'video' | 'test';

export interface TelemetryUpdate {
  fps: number;
  hazeBand: HazeBand;
  hazeScore: number;
  potholeCount: number;
  nearPothole: boolean;
  collision: CollisionAdvisory | null;
  perfMode: boolean;
}

interface Props {
  mode: FeedMode;
  videoFileUrl: string | null;
  paused: boolean;
  comparingRaw: boolean;
  filters: FilterSettings;
  pothole: PotholeSettings;
  ai: AISettings;
  t: Translations;
  cvWorker: Worker | null;
  cvReady: boolean;
  yoloWorker: Worker | null;
  yoloReady: boolean;
  onTelemetry: (data: TelemetryUpdate) => void;
  onCameraError: (kind: 'denied' | 'notfound' | 'other') => void;
  onPotholeAlert: () => void;
  onCollisionAlert: () => void;
  onHazeAlert: () => void;
}

export function CameraStage({
  mode,
  videoFileUrl,
  paused,
  comparingRaw,
  filters,
  pothole,
  ai,
  t,
  cvWorker,
  cvReady,
  yoloWorker,
  yoloReady,
  onTelemetry,
  onCameraError,
  onPotholeAlert,
  onCollisionAlert,
  onHazeAlert,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);

  // Store changing props in refs so the rAF loop never restarts on state changes
  const filtersRef = useRef(filters);
  const potholeRef = useRef(pothole);
  const aiRef = useRef(ai);
  const pausedRef = useRef(paused);
  const comparingRef = useRef(comparingRaw);
  const cvReadyRef = useRef(cvReady);
  const yoloReadyRef = useRef(yoloReady);
  const tRef = useRef(t);

  filtersRef.current = filters;
  potholeRef.current = pothole;
  aiRef.current = ai;
  pausedRef.current = paused;
  comparingRef.current = comparingRaw;
  cvReadyRef.current = cvReady;
  yoloReadyRef.current = yoloReady;
  tRef.current = t;

  const confirmedRef = useRef<ConfirmedPothole[]>([]);
  const debugCandsRef = useRef<PotholeCandidate[]>([]);
  const debugBitmapRef = useRef<HTMLCanvasElement | null>(null);
  const detectionsRef = useRef<YoloDetection[]>([]);
  const collisionRef = useRef<CollisionAdvisory | null>(null);
  const cvBusyRef = useRef(false);
  const yoloBusyRef = useRef(false);
  const airlightRef = useRef<[number, number, number]>([0.82, 0.84, 0.86]);
  const hazeScoreRef = useRef(0.35);
  const hazeBandRef = useRef<HazeBand>('medium');
  const perfModeRef = useRef(false);
  const aiSizeOverrideRef = useRef<number | null>(null);
  const autoFiltersRef = useRef<FilterSettings | null>(null);

  // Attach worker result listeners cleanly
  useEffect(() => {
    if (!cvWorker) return;
    const handler = (ev: MessageEvent) => {
      const msg = ev.data;
      if (msg?.type === 'result') {
        cvBusyRef.current = false;
        confirmedRef.current = msg.confirmed || [];
        debugCandsRef.current = msg.debugCandidates || [];
        if (msg.debugBuffer && msg.debugWidth && msg.debugHeight) {
          if (!debugBitmapRef.current) {
            debugBitmapRef.current = document.createElement('canvas');
          }
          const dc = debugBitmapRef.current;
          if (dc.width !== msg.debugWidth || dc.height !== msg.debugHeight) {
            dc.width = msg.debugWidth;
            dc.height = msg.debugHeight;
          }
          const dctx = dc.getContext('2d');
          if (dctx) {
            const img = new ImageData(
              new Uint8ClampedArray(msg.debugBuffer),
              msg.debugWidth,
              msg.debugHeight,
            );
            dctx.putImageData(img, 0, 0);
          }
        } else if (msg.debugMode === 'off' || msg.debugMode === 'contours') {
          debugBitmapRef.current = null;
        }
        const hasNear = confirmedRef.current.some((p) => p.distanceBand === 'near');
        if (hasNear && !pausedRef.current && potholeRef.current.enabled) {
          onPotholeAlert();
        }
      } else if (msg?.type === 'error') {
        cvBusyRef.current = false;
      }
    };
    cvWorker.addEventListener('message', handler);
    return () => cvWorker.removeEventListener('message', handler);
  }, [cvWorker, onPotholeAlert]);

  useEffect(() => {
    if (!yoloWorker) return;
    const handler = (ev: MessageEvent) => {
      const msg = ev.data;
      if (msg?.type === 'result') {
        yoloBusyRef.current = false;
        detectionsRef.current = msg.detections || [];
        collisionRef.current = msg.advisory || null;
        if (msg.advisory?.active && aiRef.current.collisionWarning && !pausedRef.current) {
          onCollisionAlert();
        }
      } else if (msg?.type === 'error') {
        yoloBusyRef.current = false;
      }
    };
    yoloWorker.addEventListener('message', handler);
    return () => yoloWorker.removeEventListener('message', handler);
  }, [yoloWorker, onCollisionAlert]);

  // Clear overlays when features turn off
  useEffect(() => {
    if (!pothole.enabled) {
      confirmedRef.current = [];
      debugCandsRef.current = [];
      debugBitmapRef.current = null;
      cvWorker?.postMessage({ type: 'reset' });
    }
  }, [pothole.enabled, cvWorker]);

  useEffect(() => {
    if (!ai.enabled) {
      detectionsRef.current = [];
      collisionRef.current = null;
    }
  }, [ai.enabled]);

  // Manage camera stream / video file / Wake Lock
  useEffect(() => {
    const video = videoRef.current;
    let stream: MediaStream | null = null;
    let wakeLock: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquireWakeLock = async () => {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') {
          wakeLock = await navigator.wakeLock.request('screen');
        }
      } catch {
        // Wake lock unsupported or denied in low-power mode
      }
    };

    const handleVis = () => {
      if (document.visibilityState === 'visible' && mode !== 'idle') {
        void acquireWakeLock();
      }
    };

    if (mode !== 'idle') {
      void acquireWakeLock();
      document.addEventListener('visibilitychange', handleVis);
    }

    if (mode === 'camera' && video) {
      (async () => {
        if (!navigator.mediaDevices?.getUserMedia) {
          onCameraError('notfound');
          return;
        }
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
          if (cancelled) {
            stream.getTracks().forEach((tr) => tr.stop());
            return;
          }
          video.srcObject = stream;
          video.src = '';
          await video.play();
        } catch (err) {
          if (cancelled) return;
          const name = err instanceof DOMException ? err.name : '';
          if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
            onCameraError('denied');
          } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
            onCameraError('notfound');
          } else {
            onCameraError('other');
          }
        }
      })();
    } else if (mode === 'video' && video && videoFileUrl) {
      video.srcObject = null;
      video.src = videoFileUrl;
      video.loop = true;
      void video.play().catch(() => {});
    } else if (video) {
      video.srcObject = null;
      video.removeAttribute('src');
    }

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVis);
      if (stream) {
        stream.getTracks().forEach((tr) => tr.stop());
      }
      if (wakeLock) {
        void wakeLock.release().catch(() => {});
      }
    };
  }, [mode, videoFileUrl, onCameraError]);

  // Play / pause video element when toggled
  useEffect(() => {
    const video = videoRef.current;
    if (!video || (mode !== 'camera' && mode !== 'video')) return;
    if (paused) video.pause();
    else void video.play().catch(() => {});
  }, [paused, mode]);

  // Main WebGL + Overlay + Worker dispatch loop
  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    if (!glCanvas || !overlayCanvas) return;
    const overlayCtx = overlayCanvas.getContext('2d');
    if (!overlayCtx) return;

    const pipeline = new DehazePipeline(glCanvas);
    let testScene: SyntheticFogScene | null = null;
    if (mode === 'test') {
      testScene = new SyntheticFogScene();
    }

    // Reusable tiny offscreen canvases for haze estimation & CV downscaling
    const hazeCanvas = document.createElement('canvas');
    hazeCanvas.width = 64;
    hazeCanvas.height = 36;
    const hazeCtx = hazeCanvas.getContext('2d', { willReadFrequently: true });

    const cvCanvas = document.createElement('canvas');
    const cvCtx = cvCanvas.getContext('2d', { willReadFrequently: true });

    let rafId = 0;
    let cancelled = false;
    let lastTs = performance.now();
    let lastHazeTs = 0;
    let lastCvTs = 0;
    let lastYoloTs = 0;
    let lastHudTs = 0;
    let frameCount = 0;
    let fpsAccumStart = performance.now();
    let currentFps = 0;
    let lowFpsStreak = 0;

    const drawOverlay = (w: number, h: number, now: number) => {
      if (overlayCanvas.width !== w || overlayCanvas.height !== h) {
        overlayCanvas.width = w;
        overlayCanvas.height = h;
      }
      overlayCtx.clearRect(0, 0, w, h);

      const pCfg = potholeRef.current;
      const aCfg = aiRef.current;
      const confirmed = confirmedRef.current;
      const isRaw = comparingRef.current;

      if (isRaw) return;

      // 1. Optional CV debug map background (darkness or edges)
      if (
        pCfg.enabled &&
        (pCfg.debugView === 'darkness' || pCfg.debugView === 'edges') &&
        debugBitmapRef.current
      ) {
        overlayCtx.save();
        overlayCtx.globalAlpha = 0.62;
        overlayCtx.drawImage(debugBitmapRef.current, 0, 0, w, h);
        overlayCtx.restore();
      }

      // 2. Road ROI trapezoid tint (subtle green clear, amber when pothole ahead)
      if (pCfg.enabled) {
        const roi = buildRoadRoi(pCfg.horizonHeight, pCfg.roadWidth);
        const poly = getRoiPolygon(roi);
        const hasPothole = confirmed.length > 0;
        overlayCtx.save();
        overlayCtx.beginPath();
        overlayCtx.moveTo(poly[0].x * w, poly[0].y * h);
        overlayCtx.lineTo(poly[1].x * w, poly[1].y * h);
        overlayCtx.lineTo(poly[2].x * w, poly[2].y * h);
        overlayCtx.lineTo(poly[3].x * w, poly[3].y * h);
        overlayCtx.closePath();

        overlayCtx.fillStyle = hasPothole
          ? 'rgba(245, 158, 11, 0.10)'
          : 'rgba(16, 185, 129, 0.08)';
        overlayCtx.fill();

        overlayCtx.strokeStyle =
          pCfg.debugView !== 'off'
            ? 'rgba(245, 158, 11, 0.85)'
            : hasPothole
              ? 'rgba(245, 158, 11, 0.40)'
              : 'rgba(16, 185, 129, 0.35)';
        overlayCtx.lineWidth = pCfg.debugView !== 'off' ? 2 : 1.5;
        overlayCtx.setLineDash([8, 6]);
        overlayCtx.stroke();
        overlayCtx.restore();
      }

      // 3. Debug raw contours & rejection reasons
      if (pCfg.enabled && pCfg.debugView !== 'off') {
        overlayCtx.save();
        overlayCtx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
        for (const cand of debugCandsRef.current) {
          const rejected = Boolean(cand.rejectedReason);
          overlayCtx.strokeStyle = rejected ? 'rgba(148, 163, 184, 0.5)' : 'rgba(56, 189, 248, 0.9)';
          overlayCtx.lineWidth = 1.5;
          overlayCtx.strokeRect(cand.bbox.x * w, cand.bbox.y * h, cand.bbox.w * w, cand.bbox.h * h);
          const tag = rejected ? cand.rejectedReason! : cand.score.toFixed(2);
          overlayCtx.fillStyle = 'rgba(11, 14, 19, 0.78)';
          overlayCtx.fillRect(cand.bbox.x * w, Math.max(0, cand.bbox.y * h - 15), tag.length * 6.8 + 8, 15);
          overlayCtx.fillStyle = rejected ? '#cbd5e1' : '#38bdf8';
          overlayCtx.fillText(tag, cand.bbox.x * w + 4, Math.max(11, cand.bbox.y * h - 4));
        }
        overlayCtx.restore();
      }

      // 4. Confirmed potholes: yellow (far) -> orange (mid) -> red pulsing (near)
      if (pCfg.enabled && confirmed.length > 0) {
        const pulse = 0.75 + 0.25 * Math.sin(now * 0.012);
        for (const ph of confirmed) {
          const fill =
            ph.distanceBand === 'near'
              ? `rgba(239, 68, 68, ${(0.42 * pulse).toFixed(2)})`
              : ph.distanceBand === 'mid'
                ? 'rgba(249, 115, 22, 0.36)'
                : 'rgba(234, 179, 8, 0.30)';
          const stroke =
            ph.distanceBand === 'near'
              ? '#ef4444'
              : ph.distanceBand === 'mid'
                ? '#f97316'
                : '#eab308';

          overlayCtx.save();
          if (ph.polygon && ph.polygon.length >= 3) {
            overlayCtx.beginPath();
            overlayCtx.moveTo(ph.polygon[0].x * w, ph.polygon[0].y * h);
            for (let i = 1; i < ph.polygon.length; i++) {
              overlayCtx.lineTo(ph.polygon[i].x * w, ph.polygon[i].y * h);
            }
            overlayCtx.closePath();
            overlayCtx.fillStyle = fill;
            overlayCtx.fill();
            overlayCtx.strokeStyle = stroke;
            overlayCtx.lineWidth = ph.distanceBand === 'near' ? 3.5 : 2.5;
            overlayCtx.stroke();
          } else {
            overlayCtx.fillStyle = fill;
            overlayCtx.fillRect(ph.bbox.x * w, ph.bbox.y * h, ph.bbox.w * w, ph.bbox.h * h);
            overlayCtx.strokeStyle = stroke;
            overlayCtx.lineWidth = 3;
            overlayCtx.strokeRect(ph.bbox.x * w, ph.bbox.y * h, ph.bbox.w * w, ph.bbox.h * h);
          }

          // Label badge ("KHADDA")
          const lx = ph.bbox.x * w;
          const ly = Math.max(20, ph.bbox.y * h - 6);
          const bandText = ph.distanceBand.toUpperCase();
          const label = `${tRef.current.khaddaBadge} · ${bandText}`;
          overlayCtx.font = '700 12px Barlow, system-ui, sans-serif';
          const tw = overlayCtx.measureText(label).width;
          overlayCtx.fillStyle = stroke;
          overlayCtx.fillRect(lx, ly - 17, tw + 10, 19);
          overlayCtx.fillStyle = ph.distanceBand === 'far' ? '#0b0e13' : '#ffffff';
          overlayCtx.fillText(label, lx + 5, ly - 3);
          overlayCtx.restore();
        }
      }

      // 5. YOLO26 object detections
      if (aCfg.enabled && detectionsRef.current.length > 0) {
        for (const d of detectionsRef.current) {
          const x = d.x1 * w;
          const y = d.y1 * h;
          const bw = (d.x2 - d.x1) * w;
          const bh = (d.y2 - d.y1) * h;
          const color = d.isHazardClass ? '#38bdf8' : '#94a3b8';

          overlayCtx.save();
          overlayCtx.strokeStyle = color;
          overlayCtx.lineWidth = d.isHazardClass ? 2.5 : 1.5;
          overlayCtx.strokeRect(x, y, bw, bh);

          const txt = `${d.label} ${Math.round(d.score * 100)}%`;
          overlayCtx.font = '600 11px Barlow, system-ui, sans-serif';
          const tw = overlayCtx.measureText(txt).width;
          overlayCtx.fillStyle = 'rgba(11, 14, 19, 0.85)';
          overlayCtx.fillRect(x, Math.max(0, y - 18), tw + 8, 18);
          overlayCtx.fillStyle = color;
          overlayCtx.fillText(txt, x + 4, Math.max(12, y - 5));
          overlayCtx.restore();
        }
      }
    };

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      let source: HTMLVideoElement | HTMLCanvasElement | null = null;
      let srcW = 0;
      let srcH = 0;

      if (mode === 'test' && testScene) {
        if (!pausedRef.current) {
          testScene.step(dtSec);
        }
        source = testScene.canvas;
        srcW = testScene.width;
        srcH = testScene.height;
      } else if ((mode === 'camera' || mode === 'video') && videoRef.current) {
        const v = videoRef.current;
        if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
          source = v;
          srcW = v.videoWidth;
          srcH = v.videoHeight;
        }
      }

      if (!source || srcW === 0 || srcH === 0) return;

      // 1. Estimate haze & atmospheric light every 500 ms on tiny 64x36 sample
      if (hazeCtx && now - lastHazeTs >= 500) {
        lastHazeTs = now;
        hazeCtx.drawImage(source, 0, 0, 64, 36);
        const sample = hazeCtx.getImageData(0, 0, 64, 36).data;
        const est = estimateHazeFromRGBA(sample, 64, 36);
        airlightRef.current = smoothAirlight(airlightRef.current, est.airlight, 0.25);
        hazeScoreRef.current = hazeScoreRef.current + (est.score - hazeScoreRef.current) * 0.3;
        hazeBandRef.current = est.band;

        if (est.band === 'high' && !pausedRef.current) {
          onHazeAlert();
        }

        if (filtersRef.current.autoMode) {
          const targets = computeAutoFilterTargets(hazeScoreRef.current);
          const base = autoFiltersRef.current ?? { ...filtersRef.current };
          autoFiltersRef.current = {
            ...filtersRef.current,
            dehazeStrength: base.dehazeStrength + (targets.dehazeStrength - base.dehazeStrength) * 0.35,
            contrast: base.contrast + (targets.contrast - base.contrast) * 0.35,
            sharpen: base.sharpen + (targets.sharpen - base.sharpen) * 0.35,
            claheLocal: base.claheLocal + (targets.claheLocal - base.claheLocal) * 0.35,
            fogLampTint: base.fogLampTint + (targets.fogLampTint - base.fogLampTint) * 0.35,
          };
        } else {
          autoFiltersRef.current = null;
        }
      }

      const activeFilters =
        filtersRef.current.autoMode && autoFiltersRef.current
          ? autoFiltersRef.current
          : filtersRef.current;

      // 2. Render WebGL dehaze pipeline
      pipeline.render(source, srcW, srcH, activeFilters, airlightRef.current, comparingRef.current);

      // 3. Draw overlays aligned with rendered canvas dimensions
      drawOverlay(glCanvas.width, glCanvas.height, now);

      // 4. Dispatch filtered frame to OpenCV pothole worker (throttled ~10–12 FPS, zero backlog)
      const cvInterval = perfModeRef.current ? 160 : 95;
      if (
        potholeRef.current.enabled &&
        cvWorker &&
        cvReadyRef.current &&
        !cvBusyRef.current &&
        !pausedRef.current &&
        cvCtx &&
        now - lastCvTs >= cvInterval
      ) {
        lastCvTs = now;
        const dims = perfModeRef.current
          ? { width: 240, height: 135 }
          : cvResolutionDims(potholeRef.current.cvResolution);
        if (cvCanvas.width !== dims.width || cvCanvas.height !== dims.height) {
          cvCanvas.width = dims.width;
          cvCanvas.height = dims.height;
        }
        cvCtx.drawImage(glCanvas, 0, 0, dims.width, dims.height);
        const frameData = cvCtx.getImageData(0, 0, dims.width, dims.height);
        const transferBuf = frameData.data.buffer;
        cvBusyRef.current = true;
        cvWorker.postMessage(
          {
            type: 'frame',
            width: dims.width,
            height: dims.height,
            buffer: transferBuf,
            horizonHeight: potholeRef.current.horizonHeight,
            roadWidth: potholeRef.current.roadWidth,
            sensitivity: potholeRef.current.sensitivity,
            rejectManholes: potholeRef.current.rejectManholes,
            debugView: potholeRef.current.debugView,
            confirmN: potholeRef.current.confirmN,
            confirmM: potholeRef.current.confirmM,
          },
          [transferBuf],
        );
      }

      // 5. Dispatch frame to YOLO26 ONNX worker via createImageBitmap (zero backlog)
      const yoloInterval = perfModeRef.current ? 320 : 180;
      if (
        aiRef.current.enabled &&
        yoloWorker &&
        yoloReadyRef.current &&
        !yoloBusyRef.current &&
        !pausedRef.current &&
        now - lastYoloTs >= yoloInterval &&
        typeof createImageBitmap === 'function'
      ) {
        lastYoloTs = now;
        yoloBusyRef.current = true;
        const targetSize = aiSizeOverrideRef.current ?? aiRef.current.inputSize;
        void createImageBitmap(glCanvas)
          .then((bitmap) => {
            if (cancelled) {
              bitmap.close();
              yoloBusyRef.current = false;
              return;
            }
            try {
              yoloWorker.postMessage(
                {
                  type: 'frame',
                  bitmap,
                  inputSize: targetSize,
                  confThreshold: aiRef.current.confidenceThreshold,
                  classNames: aiRef.current.classNames,
                },
                [bitmap],
              );
            } catch {
              try {
                bitmap.close();
              } catch {
                // ignore
              }
              yoloBusyRef.current = false;
            }
          })
          .catch(() => {
            yoloBusyRef.current = false;
          });
      }

      // 6. FPS & adaptive performance mode update (~2 Hz UI callback to avoid React churn)
      frameCount += 1;
      if (now - fpsAccumStart >= 500) {
        currentFps = Math.round((frameCount * 1000) / (now - fpsAccumStart));
        frameCount = 0;
        fpsAccumStart = now;

        if (currentFps > 0 && currentFps < 15) {
          lowFpsStreak += 1;
          if (lowFpsStreak >= 3) {
            perfModeRef.current = true;
            const cur = aiSizeOverrideRef.current ?? aiRef.current.inputSize;
            if (cur > 416) aiSizeOverrideRef.current = 416;
            else if (cur > 320) aiSizeOverrideRef.current = 320;
          }
        } else if (currentFps >= 22) {
          lowFpsStreak = 0;
          perfModeRef.current = false;
          aiSizeOverrideRef.current = null;
        }
      }

      if (now - lastHudTs >= 350) {
        lastHudTs = now;
        onTelemetry({
          fps: currentFps,
          hazeBand: hazeBandRef.current,
          hazeScore: hazeScoreRef.current,
          potholeCount: confirmedRef.current.length,
          nearPothole: confirmedRef.current.some((p) => p.distanceBand === 'near'),
          collision: collisionRef.current?.active ? collisionRef.current : null,
          perfMode: perfModeRef.current,
        });
      }
    };

    if (mode !== 'idle') {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      pipeline.dispose();
    };
  }, [mode, cvWorker, yoloWorker, onTelemetry, onHazeAlert]);

  return (
    <div className="relative flex h-full w-full items-center justify-center bg-[#0b0e13] overflow-hidden">
      {/* Hidden source video element fed into WebGL */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="pointer-events-none fixed opacity-0 h-px w-px"
      />

      {/* WebGL dehaze display canvas */}
      <canvas
        ref={glCanvasRef}
        data-testid="gl-stage"
        className="max-h-full max-w-full w-full h-full object-contain"
      />

      {/* Crisp 2D overlay canvas positioned directly over the WebGL canvas */}
      <canvas
        ref={overlayCanvasRef}
        data-testid="overlay-stage"
        className="pointer-events-none absolute inset-0 max-h-full max-w-full w-full h-full object-contain"
      />
    </div>
  );
}
