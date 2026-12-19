export type HazeBand = 'low' | 'medium' | 'high';

export interface HazeEstimate {
  /** Normalized 0 (clear) to 1 (dense fog/smoke) */
  score: number;
  band: HazeBand;
  meanDarkChannel: number;
  globalContrast: number;
  /** Estimated atmospheric light RGB in 0..1 */
  airlight: [number, number, number];
}

export interface AutoFilterTargets {
  dehazeStrength: number;
  contrast: number;
  sharpen: number;
  claheLocal: number;
  fogLampTint: number;
}

/**
 * Computes dark-channel atmospheric light (top 0.1% brightest pixels by dark channel)
 * and haze density score from a tiny RGBA sample (e.g. 64x36).
 * Reuses no large allocations; safe to run every 500 ms.
 */
export function estimateHazeFromRGBA(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): HazeEstimate {
  const pixelCount = width * height;
  if (pixelCount <= 0 || rgba.length < pixelCount * 4) {
    return {
      score: 0,
      band: 'low',
      meanDarkChannel: 0,
      globalContrast: 0.5,
      airlight: [0.85, 0.85, 0.85],
    };
  }

  let darkSum = 0;
  let lumSum = 0;
  let lumSqSum = 0;

  // Keep a small fixed-size top-K tracker for top 0.1% (at least 4 pixels)
  const topK = Math.max(4, Math.min(32, Math.ceil(pixelCount * 0.005)));
  const topDark = new Float32Array(topK);
  const topR = new Float32Array(topK);
  const topG = new Float32Array(topK);
  const topB = new Float32Array(topK);
  let minTopDark = 0;
  let minTopIdx = 0;

  // Focus upper 70% of image slightly more when estimating sky/fog airlight
  const inv255 = 1 / 255;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const i = (rowOffset + x) * 4;
      const r = rgba[i] * inv255;
      const g = rgba[i + 1] * inv255;
      const b = rgba[i + 2] * inv255;
      const dark = Math.min(r, g, b);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      darkSum += dark;
      lumSum += lum;
      lumSqSum += lum * lum;

      if (dark > minTopDark) {
        topDark[minTopIdx] = dark;
        topR[minTopIdx] = r;
        topG[minTopIdx] = g;
        topB[minTopIdx] = b;

        // Re-find min in tiny array (<= 32)
        minTopDark = topDark[0];
        minTopIdx = 0;
        for (let k = 1; k < topK; k++) {
          if (topDark[k] < minTopDark) {
            minTopDark = topDark[k];
            minTopIdx = k;
          }
        }
      }
    }
  }

  let aR = 0;
  let aG = 0;
  let aB = 0;
  let validK = 0;
  for (let k = 0; k < topK; k++) {
    if (topDark[k] > 0) {
      aR += topR[k];
      aG += topG[k];
      aB += topB[k];
      validK += 1;
    }
  }

  const airlight: [number, number, number] =
    validK > 0
      ? [
          clamp(aR / validK, 0.35, 0.99),
          clamp(aG / validK, 0.35, 0.99),
          clamp(aB / validK, 0.35, 0.99),
        ]
      : [0.85, 0.85, 0.85];

  const meanDarkChannel = darkSum / pixelCount;
  const meanLum = lumSum / pixelCount;
  const variance = Math.max(0, lumSqSum / pixelCount - meanLum * meanLum);
  const stdDev = Math.sqrt(variance);
  // Typical road scene contrast stddev is ~0.22–0.32; foggy scenes drop to 0.05–0.14
  const globalContrast = clamp(stdDev / 0.3, 0, 1);

  // Combine high mean dark channel (haze raises black floor) + low global contrast
  const darkTerm = clamp((meanDarkChannel - 0.14) / 0.56, 0, 1);
  const contrastPenalty = clamp(1 - globalContrast, 0, 1);
  const score = clamp(darkTerm * 0.65 + contrastPenalty * 0.35, 0, 1);

  return {
    score,
    band: classifyHazeBand(score),
    meanDarkChannel,
    globalContrast,
    airlight,
  };
}

export function classifyHazeBand(score: number): HazeBand {
  if (score >= 0.58) return 'high';
  if (score >= 0.3) return 'medium';
  return 'low';
}

export function smoothAirlight(
  prev: [number, number, number],
  next: [number, number, number],
  alpha = 0.2,
): [number, number, number] {
  return [
    prev[0] + (next[0] - prev[0]) * alpha,
    prev[1] + (next[1] - prev[1]) * alpha,
    prev[2] + (next[2] - prev[2]) * alpha,
  ];
}

export function computeAutoFilterTargets(hazeScore: number): AutoFilterTargets {
  const s = clamp(hazeScore, 0, 1);
  return {
    dehazeStrength: clamp(0.18 + s * 0.77, 0, 0.95),
    contrast: clamp(1.02 + s * 0.34, 1, 1.45),
    sharpen: clamp(0.12 + s * 0.58, 0, 0.85),
    claheLocal: clamp(0.15 + s * 0.45, 0, 0.75),
    fogLampTint: clamp(s * 0.32, 0, 0.45),
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
