import test from 'node:test';
import assert from 'node:assert/strict';
import { computeIoU, PotholeTracker } from './tracker';
import {
  buildRoadRoi,
  classifyDistanceBand,
  evaluatePotholeCues,
  sensitivityToThreshold,
  type PotholeCandidate,
} from './pothole';

function makeCandidate(x: number, y: number, w = 0.12, h = 0.08, score = 0.78): PotholeCandidate {
  return {
    bbox: { x, y, w, h },
    polygon: [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ],
    score,
    distanceBand: classifyDistanceBand(y + h, 0.55),
    areaNorm: w * h,
    solidity: 0.85,
    aspectRatio: w / h,
    ringContrast: 0.25,
    edgeDensity: 0.35,
    textureVar: 18,
  };
}

test('computeIoU returns 1 for identical boxes and 0 for disjoint boxes', () => {
  assert.equal(computeIoU({ x: 0.2, y: 0.5, w: 0.1, h: 0.1 }, { x: 0.2, y: 0.5, w: 0.1, h: 0.1 }), 1);
  assert.equal(computeIoU({ x: 0.1, y: 0.5, w: 0.1, h: 0.1 }, { x: 0.5, y: 0.5, w: 0.1, h: 0.1 }), 0);
  const partial = computeIoU({ x: 0.0, y: 0.0, w: 0.2, h: 0.2 }, { x: 0.1, y: 0.0, w: 0.2, h: 0.2 });
  assert.ok(partial > 0.3 && partial < 0.36);
});

test('PotholeTracker confirms only after N of last M frames and drops after K misses', () => {
  const tracker = new PotholeTracker({ confirmN: 3, windowM: 5, maxMissedK: 2, iouThreshold: 0.2, smoothAlpha: 0.5 });
  const c = makeCandidate(0.4, 0.78);

  assert.equal(tracker.update([c], 0.55).length, 0); // 1 hit
  assert.equal(tracker.update([c], 0.55).length, 0); // 2 hits
  const confirmed3 = tracker.update([c], 0.55); // 3 hits -> confirmed!
  assert.equal(confirmed3.length, 1);
  assert.equal(confirmed3[0].distanceBand, 'near');

  // 2 missed frames keep track alive while hits >= 3 in last 5
  assert.equal(tracker.update([], 0.55).length, 1);
  assert.equal(tracker.update([], 0.55).length, 1);
  // 3rd consecutive miss exceeds maxMissedK=2 -> dropped
  assert.equal(tracker.update([], 0.55).length, 0);
});

test('evaluatePotholeCues rejects shadows, bright road markings, and regular manholes', () => {
  const good = evaluatePotholeCues({
    ringDarknessNorm: 0.8,
    edgeDensity: 0.42,
    solidity: 0.82,
    textureNorm: 0.55,
    aspectRatio: 1.8,
    ellipseResidual: 0.19,
    meanBrightness: 48,
    touchesSideBorder: false,
    areaRatio: 0.7,
    rejectManholes: true,
  });
  assert.equal(good.rejectedReason, undefined);
  assert.ok(good.score > 0.6);

  const brightMarking = evaluatePotholeCues({
    ringDarknessNorm: 0.5,
    edgeDensity: 0.5,
    solidity: 0.9,
    textureNorm: 0.1,
    aspectRatio: 1.5,
    ellipseResidual: 0.2,
    meanBrightness: 210,
    touchesSideBorder: false,
    areaRatio: 0.5,
    rejectManholes: true,
  });
  assert.equal(brightMarking.rejectedReason, 'bright-marking');

  const softShadow = evaluatePotholeCues({
    ringDarknessNorm: 0.5,
    edgeDensity: 0.03,
    solidity: 0.85,
    textureNorm: 0.2,
    aspectRatio: 1.4,
    ellipseResidual: 0.18,
    meanBrightness: 70,
    touchesSideBorder: false,
    areaRatio: 0.8,
    rejectManholes: true,
  });
  assert.equal(softShadow.rejectedReason, 'soft-shadow');

  const manhole = evaluatePotholeCues({
    ringDarknessNorm: 0.6,
    edgeDensity: 0.5,
    solidity: 0.97,
    textureNorm: 0.1,
    aspectRatio: 1.02,
    ellipseResidual: 0.03,
    meanBrightness: 65,
    touchesSideBorder: false,
    areaRatio: 0.6,
    rejectManholes: true,
  });
  assert.equal(manhole.rejectedReason, 'manhole');
});

test('ROI and sensitivity helpers stay bounded', () => {
  const roi = buildRoadRoi(0.55, 0.9);
  assert.equal(roi.topY, 0.55);
  assert.ok(roi.topHalfW < roi.bottomHalfW);
  assert.ok(sensitivityToThreshold(1) < sensitivityToThreshold(0));
});
