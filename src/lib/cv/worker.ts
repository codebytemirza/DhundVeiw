/// <reference lib="webworker" />

import {
  buildRoadRoi,
  classifyDistanceBand,
  evaluatePotholeCues,
  getRoiPolygon,
  sensitivityToThreshold,
  type PotholeCandidate,
} from './pothole';
import { PotholeTracker } from './tracker';

type CvAny = Record<string, any>;

let cv: CvAny | null = null;
let cvLoading = false;
let cvLoadError: string | null = null;

// Reusable Mat buffers allocated per resolution (zero per-frame heap leak)
let bufW = 0;
let bufH = 0;
let srcRgba: any = null;
let gray: any = null;
let claheOut: any = null;
let blurred: any = null;
let baseline: any = null;
let darkness: any = null;
let darknessMasked: any = null;
let thresh: any = null;
let morphTmp: any = null;
let morphMask: any = null;
let edges: any = null;
let edgesMasked: any = null;
let roiMask: any = null;
let claheObj: any = null;
let morphKernel: any = null;
let ringKernel: any = null;
let contourMask: any = null;
let dilatedMask: any = null;
let ringMask: any = null;
let debugRgba: any = null;
let debugUint8: Uint8ClampedArray | null = null;

let lastRoiKey = '';
const tracker = new PotholeTracker();

function freeBuffers(): void {
  const mats = [
    srcRgba,
    gray,
    claheOut,
    blurred,
    baseline,
    darkness,
    darknessMasked,
    thresh,
    morphTmp,
    morphMask,
    edges,
    edgesMasked,
    roiMask,
    contourMask,
    dilatedMask,
    ringMask,
    debugRgba,
    morphKernel,
    ringKernel,
  ];
  for (const m of mats) {
    if (m && typeof m.delete === 'function') {
      try {
        m.delete();
      } catch {
        // Ignore already-deleted Emscripten handles
      }
    }
  }
  if (claheObj && typeof claheObj.delete === 'function') {
    try {
      claheObj.delete();
    } catch {
      // ignore
    }
  }
  srcRgba = gray = claheOut = blurred = baseline = darkness = darknessMasked = null;
  thresh = morphTmp = morphMask = edges = edgesMasked = roiMask = null;
  contourMask = dilatedMask = ringMask = debugRgba = morphKernel = ringKernel = claheObj = null;
  debugUint8 = null;
  bufW = 0;
  bufH = 0;
  lastRoiKey = '';
}

function ensureBuffers(w: number, h: number): void {
  if (!cv) return;
  if (bufW === w && bufH === h && srcRgba) return;
  freeBuffers();

  bufW = w;
  bufH = h;
  srcRgba = new cv.Mat(h, w, cv.CV_8UC4);
  gray = new cv.Mat(h, w, cv.CV_8UC1);
  claheOut = new cv.Mat(h, w, cv.CV_8UC1);
  blurred = new cv.Mat(h, w, cv.CV_8UC1);
  baseline = new cv.Mat(h, w, cv.CV_8UC1);
  darkness = new cv.Mat(h, w, cv.CV_8UC1);
  darknessMasked = new cv.Mat(h, w, cv.CV_8UC1);
  thresh = new cv.Mat(h, w, cv.CV_8UC1);
  morphTmp = new cv.Mat(h, w, cv.CV_8UC1);
  morphMask = new cv.Mat(h, w, cv.CV_8UC1);
  edges = new cv.Mat(h, w, cv.CV_8UC1);
  edgesMasked = new cv.Mat(h, w, cv.CV_8UC1);
  roiMask = new cv.Mat(h, w, cv.CV_8UC1);
  contourMask = new cv.Mat(h, w, cv.CV_8UC1);
  dilatedMask = new cv.Mat(h, w, cv.CV_8UC1);
  ringMask = new cv.Mat(h, w, cv.CV_8UC1);
  debugRgba = new cv.Mat(h, w, cv.CV_8UC4);
  debugUint8 = new Uint8ClampedArray(w * h * 4);

  claheObj = new cv.CLAHE(2.5, new cv.Size(8, 8));
  const kSize = Math.max(3, Math.round(w / 80) | 1);
  morphKernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(kSize, kSize));
  const rSize = Math.max(5, Math.round(w / 42) | 1);
  ringKernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(rSize, rSize));
}

function ensureRoiMask(w: number, h: number, horizonHeight: number, roadWidth: number): void {
  if (!cv) return;
  const key = `${w}x${h}:${horizonHeight.toFixed(3)}:${roadWidth.toFixed(3)}`;
  if (key === lastRoiKey) return;
  lastRoiKey = key;

  const roi = buildRoadRoi(horizonHeight, roadWidth);
  const poly = getRoiPolygon(roi);

  roiMask.setTo(new cv.Scalar(0));
  const ptsArr = new Int32Array([
    Math.round(poly[0].x * w), Math.round(poly[0].y * h),
    Math.round(poly[1].x * w), Math.round(poly[1].y * h),
    Math.round(poly[2].x * w), Math.round(poly[2].y * h),
    Math.round(poly[3].x * w), Math.round(poly[3].y * h),
  ]);
  const ptMat = cv.matFromArray(4, 1, cv.CV_32SC2, ptsArr);
  const ptsVec = new cv.MatVector();
  ptsVec.push_back(ptMat);
  cv.fillPoly(roiMask, ptsVec, new cv.Scalar(255));
  ptMat.delete();
  ptsVec.delete();
}

function estimateRoiMedian(grayData: Uint8Array, maskData: Uint8Array): number {
  const hist = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < grayData.length; i += 2) {
    if (maskData[i] > 0) {
      hist[grayData[i]] += 1;
      total += 1;
    }
  }
  if (total === 0) return 110;
  const half = total * 0.5;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= half) return v;
  }
  return 110;
}

async function loadOpenCV(): Promise<void> {
  if (cv || cvLoading) return;
  cvLoading = true;
  self.postMessage({ type: 'status', status: 'loading' });

  try {
    const res = await fetch('/vendor/opencv.js', { cache: 'force-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status} loading /vendor/opencv.js`);
    const scriptText = await res.text();

    // Load UMD OpenCV.js cleanly as a module blob without eval()
    const blob = new Blob([`${scriptText}\nexport default globalThis.cv;\n`], {
      type: 'text/javascript',
    });
    const blobUrl = URL.createObjectURL(blob);
    let mod: { default?: any };
    try {
      mod = await import(/* @vite-ignore */ blobUrl);
    } finally {
      URL.revokeObjectURL(blobUrl);
    }

    let instance: any = mod.default || (globalThis as unknown as { cv?: any }).cv;
    if (instance && typeof instance.then === 'function') {
      instance = await instance;
    } else if (instance && !instance.Mat) {
      await new Promise<void>((resolve) => {
        instance.onRuntimeInitialized = () => resolve();
      });
    }

    if (!instance || !instance.Mat) {
      throw new Error('OpenCV Mat constructor unavailable after initialization.');
    }

    cv = instance;
    cvLoading = false;
    self.postMessage({ type: 'status', status: 'ready' });
  } catch (err) {
    cvLoading = false;
    cvLoadError = err instanceof Error ? err.message : 'Failed to load OpenCV.js';
    self.postMessage({ type: 'status', status: 'error', error: cvLoadError });
  }
}

interface ProcessMessage {
  type: 'frame';
  width: number;
  height: number;
  buffer: ArrayBuffer;
  horizonHeight: number;
  roadWidth: number;
  sensitivity: number;
  rejectManholes: boolean;
  debugView: 'off' | 'contours' | 'darkness' | 'edges';
  confirmN: number;
  confirmM: number;
}

function processFrame(msg: ProcessMessage): void {
  if (!cv) return;
  const t0 = performance.now();
  const { width: w, height: h, horizonHeight, roadWidth, sensitivity, rejectManholes, debugView } = msg;

  ensureBuffers(w, h);
  ensureRoiMask(w, h, horizonHeight, roadWidth);
  tracker.updateConfig({ confirmN: msg.confirmN, windowM: msg.confirmM });

  // Copy incoming RGBA frame directly into reusable Mat
  srcRgba.data.set(new Uint8Array(msg.buffer));

  // 1. Grayscale + CLAHE + light smoothing
  cv.cvtColor(srcRgba, gray, cv.COLOR_RGBA2GRAY);
  claheObj.apply(gray, claheOut);
  cv.GaussianBlur(claheOut, blurred, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);

  // 2. Local road baseline brightness via large Gaussian blur -> Darkness map
  const baseK = Math.max(21, (Math.round(w / 9) | 1));
  cv.GaussianBlur(blurred, baseline, new cv.Size(baseK, baseK), 0, 0, cv.BORDER_DEFAULT);
  cv.subtract(baseline, blurred, darkness);

  // Mask darkness map to road ROI only
  darknessMasked.setTo(new cv.Scalar(0));
  darkness.copyTo(darknessMasked, roiMask);

  // 3. Adaptive threshold + Otsu boost for dark pothole blobs inside ROI
  const roiMedian = estimateRoiMedian(blurred.data, roiMask.data);
  const darkCutoff = Math.max(18, Math.round(38 - sensitivity * 16));
  cv.threshold(darknessMasked, thresh, darkCutoff, 255, cv.THRESH_BINARY);

  // 4. Canny edges inside ROI (auto thresholds derived from ROI median)
  const lowC = Math.max(20, Math.round(0.55 * roiMedian));
  const highC = Math.min(220, Math.round(1.35 * roiMedian));
  cv.Canny(blurred, edges, lowC, highC);
  edgesMasked.setTo(new cv.Scalar(0));
  edges.copyTo(edgesMasked, roiMask);

  // 5. Morphology: open then close with elliptical kernel
  cv.morphologyEx(thresh, morphTmp, cv.MORPH_OPEN, morphKernel);
  cv.morphologyEx(morphTmp, morphMask, cv.MORPH_CLOSE, morphKernel);

  // 6. Find contours & score each candidate
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  cv.findContours(morphMask, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);

  const roi = buildRoadRoi(horizonHeight, roadWidth);
  const scoreThreshold = sensitivityToThreshold(sensitivity);
  const candidates: PotholeCandidate[] = [];
  const debugCandidates: PotholeCandidate[] = [];
  const rawGrayData: Uint8Array = blurred.data;
  const edgeData: Uint8Array = edgesMasked.data;
  const frameArea = w * h;

  for (let i = 0; i < contours.size(); i++) {
    const cnt = contours.get(i);
    const area = cv.contourArea(cnt);
    if (area < Math.max(18, frameArea * 0.00035)) {
      cnt.delete();
      continue;
    }

    const rect = cv.boundingRect(cnt);
    const bx = rect.x / w;
    const by = rect.y / h;
    const bw = rect.width / w;
    const bh = rect.height / h;
    const bottomYNorm = (rect.y + rect.height) / h;

    // Perspective-scaled expected area window (realistic road pothole footprints)
    const span = Math.max(0.1, 1 - roi.topY);
    const depthFrac = Math.max(0.08, Math.min(1, (bottomYNorm - roi.topY) / span));
    const expectedArea = frameArea * (0.0008 + depthFrac * depthFrac * 0.011);
    const areaRatio = area / Math.max(12, expectedArea);

    // Solidity (area / convex hull area)
    const hull = new cv.Mat();
    cv.convexHull(cnt, hull);
    const hullArea = Math.max(1, cv.contourArea(hull));
    const solidity = area / hullArea;
    hull.delete();

    // Aspect ratio & ellipse-fit residual
    const aspectRatio = rect.width / Math.max(1, rect.height);
    let ellipseResidual = 0.22;
    if (cnt.rows >= 5) {
      try {
        const rot = cv.fitEllipse(cnt);
        const rx = Math.max(1, rot.size.width * 0.5);
        const ry = Math.max(1, rot.size.height * 0.5);
        const ellArea = Math.PI * rx * ry;
        ellipseResidual = Math.min(1, Math.abs(ellArea - area) / Math.max(area, ellArea));
      } catch {
        ellipseResidual = 0.2;
      }
    }

    // Check side-border touch against road ROI trapezoid edges (shadow rejection)
    const roadHalfAtMid =
      roi.topHalfW + (roi.bottomHalfW - roi.topHalfW) * Math.max(0, Math.min(1, (by + bh * 0.5 - roi.topY) / span));
    const leftEdge = 0.5 - roadHalfAtMid;
    const rightEdge = 0.5 + roadHalfAtMid;
    const touchesSideBorder = bx <= leftEdge + 0.015 || bx + bw >= rightEdge - 0.015;

    // Surrounding ring darkness + internal texture variance
    const pad = Math.max(4, Math.round(w / 48));
    const x0 = Math.max(0, rect.x - pad);
    const y0 = Math.max(0, rect.y - pad);
    const x1 = Math.min(w, rect.x + rect.width + pad);
    const y1 = Math.min(h, rect.y + rect.height + pad);

    // Draw contour into ROI window masks for fast ring stats
    contourMask.setTo(new cv.Scalar(0));
    const singleVec = new cv.MatVector();
    singleVec.push_back(cnt);
    cv.drawContours(contourMask, singleVec, 0, new cv.Scalar(255), -1);
    singleVec.delete();
    cv.dilate(contourMask, dilatedMask, ringKernel);
    cv.subtract(dilatedMask, contourMask, ringMask);

    const cData: Uint8Array = contourMask.data;
    const rData: Uint8Array = ringMask.data;

    let inSum = 0;
    let inSq = 0;
    let inCount = 0;
    let ringSum = 0;
    let ringCount = 0;
    let rimEdgeHits = 0;
    let rimEdgeTotal = 0;

    for (let yy = y0; yy < y1; yy++) {
      const rowOff = yy * w;
      for (let xx = x0; xx < x1; xx++) {
        const idx = rowOff + xx;
        if (cData[idx] > 0) {
          const val = rawGrayData[idx];
          inSum += val;
          inSq += val * val;
          inCount += 1;
        } else if (rData[idx] > 0) {
          ringSum += rawGrayData[idx];
          ringCount += 1;
          rimEdgeTotal += 1;
          if (edgeData[idx] > 0) rimEdgeHits += 1;
        }
      }
    }

    const meanIn = inCount > 0 ? inSum / inCount : 120;
    const meanRing = ringCount > 0 ? ringSum / ringCount : meanIn;
    const varIn = inCount > 0 ? Math.max(0, inSq / inCount - meanIn * meanIn) : 0;
    const stdIn = Math.sqrt(varIn);

    const ringDarkness = (meanRing - meanIn) / 255;
    const ringDarknessNorm = Math.max(0, ringDarkness / 0.24);
    const edgeDensity = rimEdgeTotal > 0 ? rimEdgeHits / rimEdgeTotal : 0;
    const textureNorm = Math.min(1, stdIn / 42);

    const evalRes = evaluatePotholeCues({
      ringDarknessNorm,
      edgeDensity,
      solidity,
      textureNorm,
      aspectRatio,
      ellipseResidual,
      meanBrightness: meanIn,
      touchesSideBorder,
      areaRatio,
      rejectManholes,
    });

    // Subsample contour polygon points cleanly (<= 24 vertices)
    const approx = new cv.Mat();
    const peri = cv.arcLength(cnt, true);
    cv.approxPolyDP(cnt, approx, Math.max(1.5, peri * 0.025), true);
    const polygon: { x: number; y: number }[] = [];
    const data32S = approx.data32S;
    const step = Math.max(1, Math.floor(approx.rows / 24));
    for (let p = 0; p < approx.rows; p += step) {
      polygon.push({ x: data32S[p * 2] / w, y: data32S[p * 2 + 1] / h });
    }
    approx.delete();

    const cand: PotholeCandidate = {
      bbox: { x: bx, y: by, w: bw, h: bh },
      polygon,
      score: evalRes.score,
      distanceBand: classifyDistanceBand(bottomYNorm, roi.topY),
      areaNorm: area / frameArea,
      solidity,
      aspectRatio,
      ringContrast: ringDarkness,
      edgeDensity,
      textureVar: stdIn,
      rejectedReason: evalRes.rejectedReason,
    };

    if (debugView !== 'off') {
      debugCandidates.push(cand);
    }
    if (!evalRes.rejectedReason && evalRes.score >= scoreThreshold) {
      candidates.push(cand);
    }

    cnt.delete();
  }

  contours.delete();
  hierarchy.delete();

  // 9. Temporal confirmation via IoU tracker
  const confirmed = tracker.update(candidates, roi.topY);
  const elapsedMs = performance.now() - t0;

  let debugBuffer: ArrayBuffer | null = null;
  if (debugView === 'darkness' || debugView === 'edges') {
    const srcMap = debugView === 'darkness' ? darknessMasked : edgesMasked;
    cv.cvtColor(srcMap, debugRgba, cv.COLOR_GRAY2RGBA);
    if (debugUint8) {
      debugUint8.set(debugRgba.data);
      // Copy so main thread receives owned transferable buffer while worker keeps reusable array
      const copy = new Uint8ClampedArray(debugUint8);
      debugBuffer = copy.buffer;
    }
  }

  if (debugBuffer) {
    self.postMessage(
      {
        type: 'result',
        confirmed,
        debugCandidates,
        elapsedMs,
        debugWidth: w,
        debugHeight: h,
        debugBuffer,
        debugMode: debugView,
      },
      [debugBuffer],
    );
  } else {
    self.postMessage({
      type: 'result',
      confirmed,
      debugCandidates,
      elapsedMs,
      debugMode: debugView,
    });
  }
}

self.onmessage = (ev: MessageEvent) => {
  const data = ev.data;
  if (!data) return;
  if (data.type === 'init') {
    void loadOpenCV();
    return;
  }
  if (data.type === 'reset') {
    tracker.reset();
    return;
  }
  if (data.type === 'frame') {
    try {
      processFrame(data as ProcessMessage);
    } catch (err) {
      self.postMessage({
        type: 'error',
        error: err instanceof Error ? err.message : 'CV frame processing error',
      });
    }
  }
};
