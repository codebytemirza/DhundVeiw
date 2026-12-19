import type { BBox, ConfirmedPothole, PotholeCandidate, Point } from './pothole';
import { classifyDistanceBand } from './pothole';

export function computeIoU(a: BBox, b: BBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const iw = Math.max(0, x2 - x1);
  const ih = Math.max(0, y2 - y1);
  const inter = iw * ih;
  if (inter <= 0) return 0;
  const areaA = Math.max(0, a.w) * Math.max(0, a.h);
  const areaB = Math.max(0, b.w) * Math.max(0, b.h);
  const union = areaA + areaB - inter;
  return union > 0 ? inter / union : 0;
}

interface Track {
  id: number;
  bbox: BBox;
  polygon: Point[];
  score: number;
  history: boolean[]; // sliding window of length M
  missed: number;
  age: number;
}

export interface TrackerConfig {
  /** Confirm when track appears in at least N of last M frames */
  confirmN: number;
  /** Sliding window length M */
  windowM: number;
  /** Drop track after K consecutive missed frames */
  maxMissedK: number;
  /** Minimum IoU to associate detection with existing track */
  iouThreshold: number;
  /** Exponential smoothing alpha (0..1, higher = snappier) */
  smoothAlpha: number;
}

export const DEFAULT_TRACKER_CONFIG: TrackerConfig = {
  confirmN: 3,
  windowM: 5,
  maxMissedK: 4,
  iouThreshold: 0.22,
  smoothAlpha: 0.45,
};

/**
 * Simple IoU tracker with temporal confirmation (N of last M frames)
 * and exponential bounding-box smoothing to suppress transient false alarms.
 */
export class PotholeTracker {
  private nextId = 1;
  private tracks: Track[] = [];
  private config: TrackerConfig;

  constructor(config?: Partial<TrackerConfig>) {
    this.config = { ...DEFAULT_TRACKER_CONFIG, ...config };
  }

  public updateConfig(patch: Partial<TrackerConfig>): void {
    this.config = { ...this.config, ...patch };
  }

  public reset(): void {
    this.tracks = [];
  }

  public update(candidates: PotholeCandidate[], roiTopY: number): ConfirmedPothole[] {
    const matchedTracks = new Set<number>();
    const matchedCands = new Set<number>();

    // Greedy best-IoU matching (tracks count is tiny, <= 20)
    const pairs: { ti: number; ci: number; iou: number }[] = [];
    for (let ti = 0; ti < this.tracks.length; ti++) {
      for (let ci = 0; ci < candidates.length; ci++) {
        const iou = computeIoU(this.tracks[ti].bbox, candidates[ci].bbox);
        if (iou >= this.config.iouThreshold) {
          pairs.push({ ti, ci, iou });
        }
      }
    }
    pairs.sort((a, b) => b.iou - a.iou);

    const alpha = this.config.smoothAlpha;
    for (const pair of pairs) {
      if (matchedTracks.has(pair.ti) || matchedCands.has(pair.ci)) continue;
      matchedTracks.add(pair.ti);
      matchedCands.add(pair.ci);

      const tr = this.tracks[pair.ti];
      const cand = candidates[pair.ci];

      tr.bbox = {
        x: tr.bbox.x + (cand.bbox.x - tr.bbox.x) * alpha,
        y: tr.bbox.y + (cand.bbox.y - tr.bbox.y) * alpha,
        w: tr.bbox.w + (cand.bbox.w - tr.bbox.w) * alpha,
        h: tr.bbox.h + (cand.bbox.h - tr.bbox.h) * alpha,
      };
      tr.polygon = cand.polygon;
      tr.score = tr.score + (cand.score - tr.score) * 0.4;
      tr.missed = 0;
      tr.age += 1;
      tr.history.push(true);
      if (tr.history.length > this.config.windowM) {
        tr.history.shift();
      }
    }

    // Age unmatched tracks
    for (let ti = 0; ti < this.tracks.length; ti++) {
      if (matchedTracks.has(ti)) continue;
      const tr = this.tracks[ti];
      tr.missed += 1;
      tr.age += 1;
      tr.history.push(false);
      if (tr.history.length > this.config.windowM) {
        tr.history.shift();
      }
    }

    // Spawn new tracks for unmatched candidates
    for (let ci = 0; ci < candidates.length; ci++) {
      if (matchedCands.has(ci)) continue;
      const cand = candidates[ci];
      this.tracks.push({
        id: this.nextId++,
        bbox: { ...cand.bbox },
        polygon: cand.polygon,
        score: cand.score,
        history: [true],
        missed: 0,
        age: 1,
      });
    }

    // Prune dead tracks
    this.tracks = this.tracks.filter((tr) => tr.missed <= this.config.maxMissedK);

    // Emit confirmed tracks
    const confirmed: ConfirmedPothole[] = [];
    for (const tr of this.tracks) {
      let hits = 0;
      for (const h of tr.history) if (h) hits += 1;
      if (hits >= this.config.confirmN) {
        confirmed.push({
          id: tr.id,
          bbox: { ...tr.bbox },
          polygon: tr.polygon,
          score: tr.score,
          distanceBand: classifyDistanceBand(tr.bbox.y + tr.bbox.h, roiTopY),
          hits,
          age: tr.age,
        });
      }
    }

    return confirmed;
  }
}
