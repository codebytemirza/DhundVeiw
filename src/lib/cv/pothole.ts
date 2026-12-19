export interface Point {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export interface BBox {
  x: number; // normalized 0..1 left
  y: number; // normalized 0..1 top
  w: number; // normalized 0..1 width
  h: number; // normalized 0..1 height
}

export type DistanceBand = 'far' | 'mid' | 'near';

export interface RoadRoi {
  /** Top edge (horizon) Y in 0..1 */
  topY: number;
  /** Bottom edge Y in 0..1 */
  bottomY: number;
  /** Normalized half-width at horizon */
  topHalfW: number;
  /** Normalized half-width at bottom */
  bottomHalfW: number;
}

export interface PotholeCandidate {
  bbox: BBox;
  polygon: Point[];
  score: number;
  distanceBand: DistanceBand;
  areaNorm: number;
  solidity: number;
  aspectRatio: number;
  ringContrast: number;
  edgeDensity: number;
  textureVar: number;
  rejectedReason?: string;
}

export interface ConfirmedPothole {
  id: number;
  bbox: BBox;
  polygon: Point[];
  score: number;
  distanceBand: DistanceBand;
  hits: number;
  age: number;
}

export interface PotholeDetectorFrame {
  imageData: ImageData;
  roi: RoadRoi;
  sensitivity: number;
  rejectManholes: boolean;
}

/**
 * Clean pluggable interface so a future trained ML pothole model
 * can drop in without touching the UI or tracker layers.
 */
export interface PotholeDetector {
  detect(frame: PotholeDetectorFrame): PotholeCandidate[];
}

export const POTHOLE_WEIGHTS = {
  ringDarkness: 0.34,
  edgeDensity: 0.28,
  solidity: 0.16,
  texture: 0.12,
  shapeNaturalness: 0.1,
} as const;

export function buildRoadRoi(horizonHeight: number, roadWidth: number): RoadRoi {
  const topY = Math.max(0.32, Math.min(0.75, horizonHeight));
  const bottomY = 0.99;
  const clampedWidth = Math.max(0.45, Math.min(1.0, roadWidth));
  const bottomHalfW = 0.49 * clampedWidth;
  const topHalfW = bottomHalfW * 0.24;
  return { topY, bottomY, topHalfW, bottomHalfW };
}

export function getRoiPolygon(roi: RoadRoi): [Point, Point, Point, Point] {
  return [
    { x: 0.5 - roi.topHalfW, y: roi.topY },
    { x: 0.5 + roi.topHalfW, y: roi.topY },
    { x: 0.5 + roi.bottomHalfW, y: roi.bottomY },
    { x: 0.5 - roi.bottomHalfW, y: roi.bottomY },
  ];
}

export function sensitivityToThreshold(sensitivity: number): number {
  const s = Math.max(0, Math.min(1, sensitivity));
  // s=0 -> strict 0.72, s=0.55 -> 0.47, s=1 -> sensitive 0.27
  return 0.72 - s * 0.45;
}

export function classifyDistanceBand(bottomYNorm: number, roiTopY: number): DistanceBand {
  const span = Math.max(0.1, 1 - roiTopY);
  const rel = (bottomYNorm - roiTopY) / span;
  if (rel >= 0.66) return 'near';
  if (rel >= 0.34) return 'mid';
  return 'far';
}

export interface CueMetrics {
  /** Relative darkness inside contour vs surrounding ring (0..1+) */
  ringDarknessNorm: number;
  /** Fraction of boundary pixels matching Canny edge (0..1) */
  edgeDensity: number;
  /** Contour area / convex hull area (0..1) */
  solidity: number;
  /** Internal gray variance normalized (0..1) */
  textureNorm: number;
  /** Width / height ratio */
  aspectRatio: number;
  /** Ellipse fit residual (0 = perfect ellipse, >0.2 irregular) */
  ellipseResidual: number;
  /** Mean brightness inside contour (0..255) */
  meanBrightness: number;
  /** Touches ROI left/right border (often tree/building shadow) */
  touchesSideBorder: boolean;
  /** Perspective-adjusted area relative to expected band */
  areaRatio: number;
  /** Optionally reject regular manhole covers */
  rejectManholes: boolean;
}

export interface CueEvaluation {
  score: number;
  rejectedReason?: string;
}

/**
 * Pure heuristic scoring and false-positive rejection function.
 * Easy to unit-test and tune on real roads.
 */
export function evaluatePotholeCues(c: CueMetrics): CueEvaluation {
  if (c.areaRatio < 0.04) {
    return { score: 0, rejectedReason: 'noise-small' };
  }
  if (c.areaRatio > 4.5 || c.touchesSideBorder) {
    return { score: 0, rejectedReason: 'shadow-large' };
  }
  // Reject bright road markings / lane paint
  if (c.meanBrightness > 165) {
    return { score: 0, rejectedReason: 'bright-marking' };
  }
  // Reject thin elongated lane stripes or cracks
  if (c.aspectRatio > 4.6 || c.aspectRatio < 0.24) {
    return { score: 0, rejectedReason: 'elongated-marking' };
  }
  // Reject soft shadows that have almost no Canny rim or darkness drop
  if (c.ringDarknessNorm < 0.11) {
    return { score: 0, rejectedReason: 'weak-contrast' };
  }
  if (c.edgeDensity < 0.09) {
    return { score: 0, rejectedReason: 'soft-shadow' };
  }
  // Optional manhole rejection: very circular/elliptical with overly uniform texture
  if (
    c.rejectManholes &&
    c.ellipseResidual < 0.065 &&
    c.solidity > 0.94 &&
    c.aspectRatio > 0.72 &&
    c.aspectRatio < 1.38 &&
    c.textureNorm < 0.22
  ) {
    return { score: 0, rejectedReason: 'manhole' };
  }

  // Natural irregular pothole shape score (neither ultra-perfect circle nor shredded noise)
  const shapeNaturalness = clamp(
    1 - Math.abs(c.ellipseResidual - 0.18) * 3.0 - Math.max(0, c.aspectRatio - 2.6) * 0.28,
    0,
    1,
  );
  const darkScore = clamp(c.ringDarknessNorm, 0, 1);
  const edgeScore = clamp(c.edgeDensity * 1.45, 0, 1);
  const solidityScore = clamp((c.solidity - 0.45) / 0.5, 0, 1);
  const textureScore = clamp(c.textureNorm, 0, 1);

  const score = clamp(
    darkScore * POTHOLE_WEIGHTS.ringDarkness +
      edgeScore * POTHOLE_WEIGHTS.edgeDensity +
      solidityScore * POTHOLE_WEIGHTS.solidity +
      textureScore * POTHOLE_WEIGHTS.texture +
      shapeNaturalness * POTHOLE_WEIGHTS.shapeNaturalness,
    0,
    1,
  );

  return { score };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
