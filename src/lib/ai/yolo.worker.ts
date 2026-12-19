/// <reference lib="webworker" />

import * as ort from 'onnxruntime-web';
import {
  computeLetterbox,
  evaluateCollisionAdvisory,
  parseLogitsAndBoxes,
  parseYoloOutput,
  type LetterboxMeta,
  type YoloDetection,
} from './yoloParse';

// Self-hosted WASM assets copied by scripts/copy-vendor.mjs (no CDN at runtime)
ort.env.wasm.wasmPaths = '/vendor/ort/';
ort.env.wasm.proxy = false;
ort.env.wasm.numThreads =
  typeof self !== 'undefined' && (self as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated
    ? Math.min(4, navigator.hardwareConcurrency || 1)
    : 1;

let session: ort.InferenceSession | null = null;
let inputName = '';
let fixedInputSize: number | null = null;
let activeBackend: 'webgpu' | 'wasm' | 'none' = 'none';
let prevMaxHazardArea = 0;

// Reusable letterbox canvas & NCHW float32 tensor buffer (zero per-frame allocations)
let letterboxCanvas: OffscreenCanvas | null = null;
let letterboxCtx: OffscreenCanvasRenderingContext2D | null = null;
let tensorBuf: Float32Array | null = null;
let tensorSize = 0;

function ensureTensorBuffers(size: number): void {
  if (tensorSize === size && tensorBuf && letterboxCanvas && letterboxCtx) return;
  tensorSize = size;
  tensorBuf = new Float32Array(3 * size * size);
  letterboxCanvas = new OffscreenCanvas(size, size);
  letterboxCtx = letterboxCanvas.getContext('2d', { willReadFrequently: true });
}

function detectFixedInputSize(s: ort.InferenceSession, name: string): number | null {
  try {
    const metaList = s.inputMetadata as unknown as Array<{ name: string; shape?: Array<number | string> }>;
    const info = metaList?.find((m) => m.name === name);
    const shape = info?.shape;
    if (Array.isArray(shape) && shape.length === 4) {
      const h = shape[2];
      const w = shape[3];
      if (typeof h === 'number' && typeof w === 'number' && h > 0 && h === w) {
        return h;
      }
    }
  } catch {
    // ignore metadata inspection errors
  }
  return null;
}

async function loadModel(modelBuffer: ArrayBuffer): Promise<void> {
  if (session) {
    try {
      await session.release();
    } catch {
      // ignore
    }
    session = null;
    fixedInputSize = null;
    activeBackend = 'none';
  }

  self.postMessage({ type: 'status', status: 'loading', backend: 'none' });

  const hasWebGPU = typeof navigator !== 'undefined' && 'gpu' in navigator;
  const attempts: Array<{ ep: 'webgpu' | 'wasm'; label: 'webgpu' | 'wasm' }> = hasWebGPU
    ? [
        { ep: 'webgpu', label: 'webgpu' },
        { ep: 'wasm', label: 'wasm' },
      ]
    : [{ ep: 'wasm', label: 'wasm' }];

  let lastErr: unknown = null;
  for (const attempt of attempts) {
    try {
      // Clone bytes per attempt so a failed WebGPU init can never detach the buffer before WASM fallback
      const bytesCopy = new Uint8Array(modelBuffer.slice(0));
      const created = await ort.InferenceSession.create(bytesCopy, {
        executionProviders: [attempt.ep],
        graphOptimizationLevel: 'all',
      });
      session = created;
      inputName = created.inputNames[0];
      fixedInputSize = detectFixedInputSize(created, inputName);
      activeBackend = attempt.label;
      prevMaxHazardArea = 0;
      self.postMessage({
        type: 'status',
        status: 'ready',
        backend: activeBackend,
        fixedInputSize,
      });
      return;
    } catch (err) {
      lastErr = err;
    }
  }

  self.postMessage({
    type: 'status',
    status: 'error',
    backend: 'none',
    error: lastErr instanceof Error ? lastErr.message : 'ONNX session creation failed',
  });
}

async function runInference(
  bitmap: ImageBitmap,
  requestedInputSize: number,
  confThreshold: number,
  classNames: string[],
): Promise<void> {
  if (!session || !inputName) {
    bitmap.close();
    return;
  }

  const inputSize = fixedInputSize ?? requestedInputSize;
  const t0 = performance.now();
  let bitmapClosed = false;
  try {
    ensureTensorBuffers(inputSize);
    if (!letterboxCtx || !tensorBuf) {
      bitmap.close();
      bitmapClosed = true;
      return;
    }

    const meta: LetterboxMeta = computeLetterbox(bitmap.width, bitmap.height, inputSize);
    const drawW = Math.round(bitmap.width * meta.scale);
    const drawH = Math.round(bitmap.height * meta.scale);

    // Gray padding 114 as expected by YOLO models
    letterboxCtx.fillStyle = 'rgb(114, 114, 114)';
    letterboxCtx.fillRect(0, 0, inputSize, inputSize);
    letterboxCtx.drawImage(bitmap, meta.padX, meta.padY, drawW, drawH);
    bitmap.close();
    bitmapClosed = true;

    const imgData = letterboxCtx.getImageData(0, 0, inputSize, inputSize).data;
    const hw = inputSize * inputSize;
    const inv255 = 1 / 255;
    for (let i = 0; i < hw; i++) {
      const p = i * 4;
      tensorBuf[i] = imgData[p] * inv255;
      tensorBuf[hw + i] = imgData[p + 1] * inv255;
      tensorBuf[2 * hw + i] = imgData[p + 2] * inv255;
    }

    const inputTensor = new ort.Tensor('float32', tensorBuf, [1, 3, inputSize, inputSize]);
    const outputs = await session.run({ [inputName]: inputTensor });

    let detections: YoloDetection[] = [];
    if (outputs.logits && outputs.pred_boxes) {
      detections = parseLogitsAndBoxes(
        outputs.logits.data as Float32Array,
        outputs.logits.dims,
        outputs.pred_boxes.data as Float32Array,
        outputs.pred_boxes.dims,
        meta,
        classNames,
        confThreshold,
        0.45,
      );
    } else {
      const firstKey = session.outputNames[0];
      const outTensor = outputs[firstKey];
      if (!outTensor) {
        throw new Error('Model returned no usable output tensor.');
      }
      detections = parseYoloOutput(
        outTensor.data as Float32Array,
        outTensor.dims,
        meta,
        classNames,
        confThreshold,
        0.45,
      );
    }

    const { advisory, maxArea } = evaluateCollisionAdvisory(detections, prevMaxHazardArea);
    prevMaxHazardArea = maxArea;

    const elapsedMs = performance.now() - t0;
    self.postMessage({
      type: 'result',
      detections,
      advisory,
      elapsedMs,
      backend: activeBackend,
    });
  } catch (err) {
    if (!bitmapClosed) {
      try {
        bitmap.close();
      } catch {
        // ignore
      }
    }
    self.postMessage({
      type: 'error',
      error: err instanceof Error ? err.message : 'YOLO inference failed',
    });
  }
}

self.onmessage = async (ev: MessageEvent) => {
  const data = ev.data;
  if (!data) return;

  if (data.type === 'load') {
    await loadModel(data.buffer as ArrayBuffer);
    return;
  }

  if (data.type === 'unload') {
    if (session) {
      try {
        await session.release();
      } catch {
        // ignore
      }
      session = null;
    }
    activeBackend = 'none';
    prevMaxHazardArea = 0;
    self.postMessage({ type: 'status', status: 'idle', backend: 'none' });
    return;
  }

  if (data.type === 'frame') {
    await runInference(
      data.bitmap as ImageBitmap,
      data.inputSize as number,
      data.confThreshold as number,
      data.classNames as string[],
    );
  }
};
