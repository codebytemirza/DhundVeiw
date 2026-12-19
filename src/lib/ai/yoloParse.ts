export interface LetterboxMeta {
  scale: number;
  padX: number;
  padY: number;
  srcWidth: number;
  srcHeight: number;
  targetSize: number;
}

export interface YoloDetection {
  /** Normalized 0..1 coordinates on the original frame */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  score: number;
  classId: number;
  label: string;
  isHazardClass: boolean;
}

export interface CollisionAdvisory {
  active: boolean;
  label: string;
  areaFraction: number;
  heightFraction: number;
  rapidGrowth: boolean;
}

export const HAZARD_CLASS_NAMES = new Set([
  'person',
  'bicycle',
  'car',
  'motorcycle',
  'bus',
  'truck',
  'cow',
  'horse',
  'dog',
  'sheep',
  'cat',
]);

export function computeLetterbox(
  srcWidth: number,
  srcHeight: number,
  targetSize: number,
): LetterboxMeta {
  const scale = Math.min(targetSize / Math.max(1, srcWidth), targetSize / Math.max(1, srcHeight));
  const scaledW = Math.round(srcWidth * scale);
  const scaledH = Math.round(srcHeight * scale);
  const padX = (targetSize - scaledW) * 0.5;
  const padY = (targetSize - scaledH) * 0.5;
  return { scale, padX, padY, srcWidth, srcHeight, targetSize };
}

export function unletterboxBox(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  meta: LetterboxMeta,
): { x1: number; y1: number; x2: number; y2: number } {
  const ox1 = (x1 - meta.padX) / meta.scale;
  const oy1 = (y1 - meta.padY) / meta.scale;
  const ox2 = (x2 - meta.padX) / meta.scale;
  const oy2 = (y2 - meta.padY) / meta.scale;
  return {
    x1: clamp01(ox1 / Math.max(1, meta.srcWidth)),
    y1: clamp01(oy1 / Math.max(1, meta.srcHeight)),
    x2: clamp01(ox2 / Math.max(1, meta.srcWidth)),
    y2: clamp01(oy2 / Math.max(1, meta.srcHeight)),
  };
}

export function boxIoU(
  a: { x1: number; y1: number; x2: number; y2: number },
  b: { x1: number; y1: number; x2: number; y2: number },
): number {
  const ix1 = Math.max(a.x1, b.x1);
  const iy1 = Math.max(a.y1, b.y1);
  const ix2 = Math.min(a.x2, b.x2);
  const iy2 = Math.min(a.y2, b.y2);
  const iw = Math.max(0, ix2 - ix1);
  const ih = Math.max(0, iy2 - iy1);
  const inter = iw * ih;
  if (inter <= 0) return 0;
  const areaA = Math.max(0, a.x2 - a.x1) * Math.max(0, a.y2 - a.y1);
  const areaB = Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);
  const union = areaA + areaB - inter;
  return union > 0 ? inter / union : 0;
}

export function applyNMS(detections: YoloDetection[], iouThreshold = 0.45): YoloDetection[] {
  const sorted = [...detections].sort((a, b) => b.score - a.score);
  const kept: YoloDetection[] = [];
  const suppressed = new Uint8Array(sorted.length);

  for (let i = 0; i < sorted.length; i++) {
    if (suppressed[i]) continue;
    const cur = sorted[i];
    kept.push(cur);
    for (let j = i + 1; j < sorted.length; j++) {
      if (suppressed[j]) continue;
      if (sorted[j].classId !== cur.classId) continue;
      if (boxIoU(cur, sorted[j]) > iouThreshold) {
        suppressed[j] = 1;
      }
    }
  }
  return kept;
}

/**
 * Dual-format YOLO26 / YOLOv8/11 ONNX output parser:
 *  - End-to-end NMS-free: [1, 300, 6] => [x1, y1, x2, y2, score, classId]
 *  - Classic raw head:    [1, 4+nc, N] => [cx, cy, w, h, class scores...] + NMS
 */
export function parseYoloOutput(
  data: Float32Array,
  dims: readonly number[],
  meta: LetterboxMeta,
  classNames: string[],
  confThreshold: number,
  nmsIoU = 0.45,
): YoloDetection[] {
  if (dims.length !== 3 || dims[0] !== 1) return [];
  const d1 = dims[1];
  const d2 = dims[2];

  const makeLabel = (cid: number): { label: string; isHazardClass: boolean } => {
    const raw = classNames[cid] ?? `cls_${cid}`;
    return {
      label: raw,
      isHazardClass: HAZARD_CLASS_NAMES.has(raw.toLowerCase()),
    };
  };

  // Format A: End-to-end NMS-free [1, N, 6] (e.g. YOLO26 exported with nms=True / end2end)
  if (d2 === 6) {
    const out: YoloDetection[] = [];
    for (let i = 0; i < d1; i++) {
      const off = i * 6;
      const score = data[off + 4];
      if (score < confThreshold) continue;
      const x1 = data[off];
      const y1 = data[off + 1];
      const x2 = data[off + 2];
      const y2 = data[off + 3];
      const classId = Math.round(data[off + 5]);
      if (x2 <= x1 || y2 <= y1) continue;
      const mapped = unletterboxBox(x1, y1, x2, y2, meta);
      const { label, isHazardClass } = makeLabel(classId);
      out.push({ ...mapped, score, classId, label, isHazardClass });
    }
    return out;
  }

  // Format B: Classic transposed [1, 4+nc, N]
  if (d1 >= 5 && d2 > d1) {
    const nc = d1 - 4;
    const raw: YoloDetection[] = [];
    for (let i = 0; i < d2; i++) {
      let bestClass = 0;
      let bestScore = -1;
      for (let c = 0; c < nc; c++) {
        const s = data[(4 + c) * d2 + i];
        if (s > bestScore) {
          bestScore = s;
          bestClass = c;
        }
      }
      if (bestScore < confThreshold) continue;

      const cx = data[0 * d2 + i];
      const cy = data[1 * d2 + i];
      const bw = data[2 * d2 + i];
      const bh = data[3 * d2 + i];
      if (bw <= 1 || bh <= 1) continue;

      const mapped = unletterboxBox(cx - bw * 0.5, cy - bh * 0.5, cx + bw * 0.5, cy + bh * 0.5, meta);
      const { label, isHazardClass } = makeLabel(bestClass);
      raw.push({ ...mapped, score: bestScore, classId: bestClass, label, isHazardClass });
    }
    return applyNMS(raw, nmsIoU);
  }

  return [];
}

function sigmoid(x: number): number {
  if (x < -30) return 0;
  if (x > 30) return 1;
  return 1 / (1 + Math.exp(-x));
}

/**
 * Dual-output Hugging Face / transformers.js YOLOS / YOLO26n format:
 *  - logits:     [1, N, nc]  (raw class logits -> sigmoid)
 *  - pred_boxes: [1, N, 4]   ([cx, cy, w, h] normalized 0..1 on letterboxed input)
 */
export function parseLogitsAndBoxes(
  logitsData: Float32Array,
  logitsDims: readonly number[],
  boxesData: Float32Array,
  boxesDims: readonly number[],
  meta: LetterboxMeta,
  classNames: string[],
  confThreshold: number,
  nmsIoU = 0.45,
): YoloDetection[] {
  if (logitsDims.length !== 3 || boxesDims.length !== 3) return [];
  const numQueries = Math.min(logitsDims[1], boxesDims[1]);
  const numClasses = logitsDims[2];
  if (numQueries <= 0 || numClasses <= 0 || boxesDims[2] !== 4) return [];

  const raw: YoloDetection[] = [];
  for (let i = 0; i < numQueries; i++) {
    const logOff = i * numClasses;
    let bestClass = 0;
    let bestLogit = -Infinity;
    for (let c = 0; c < numClasses; c++) {
      const v = logitsData[logOff + c];
      if (v > bestLogit) {
        bestLogit = v;
        bestClass = c;
      }
    }
    const score = sigmoid(bestLogit);
    if (score < confThreshold) continue;

    const bOff = i * 4;
    const cx = boxesData[bOff] * meta.targetSize;
    const cy = boxesData[bOff + 1] * meta.targetSize;
    const bw = boxesData[bOff + 2] * meta.targetSize;
    const bh = boxesData[bOff + 3] * meta.targetSize;
    if (bw <= 1 || bh <= 1) continue;

    const mapped = unletterboxBox(cx - bw * 0.5, cy - bh * 0.5, cx + bw * 0.5, cy + bh * 0.5, meta);
    const label = classNames[bestClass] ?? `cls_${bestClass}`;
    raw.push({
      ...mapped,
      score,
      classId: bestClass,
      label,
      isHazardClass: HAZARD_CLASS_NAMES.has(label.toLowerCase()),
    });
  }

  return applyNMS(raw, nmsIoU);
}

/**
 * Simple advisory forward-collision warning: triggers when a highlighted vehicle
 * or person covers a large fraction of the frame height/area or grows rapidly.
 */
export function evaluateCollisionAdvisory(
  detections: YoloDetection[],
  prevMaxArea: number,
): { advisory: CollisionAdvisory; maxArea: number } {
  let maxArea = 0;
  let maxHeight = 0;
  let bestLabel = '';

  for (const d of detections) {
    if (!d.isHazardClass) continue;
    const bw = Math.max(0, d.x2 - d.x1);
    const bh = Math.max(0, d.y2 - d.y1);
    const area = bw * bh;
    if (area > maxArea) {
      maxArea = area;
      maxHeight = bh;
      bestLabel = d.label;
    }
  }

  const rapidGrowth = prevMaxArea > 0.025 && maxArea > prevMaxArea * 1.38 && maxArea > 0.06;
  const active = maxHeight >= 0.42 || maxArea >= 0.14 || rapidGrowth;

  return {
    advisory: {
      active,
      label: bestLabel,
      areaFraction: maxArea,
      heightFraction: maxHeight,
      rapidGrowth,
    },
    maxArea,
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}
