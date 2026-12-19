import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyHazeBand,
  computeAutoFilterTargets,
  estimateHazeFromRGBA,
  smoothAirlight,
} from './haze';

test('estimateHazeFromRGBA distinguishes clear high-contrast scene from dense gray fog', () => {
  const w = 16;
  const h = 16;

  // Dense uniform fog frame
  const fog = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    fog[i * 4] = 205;
    fog[i * 4 + 1] = 210;
    fog[i * 4 + 2] = 215;
    fog[i * 4 + 3] = 255;
  }
  const fogEst = estimateHazeFromRGBA(fog, w, h);
  assert.equal(fogEst.band, 'high');
  assert.ok(fogEst.score > 0.7);
  assert.ok(fogEst.airlight[0] > 0.75);

  // Clear high-contrast checkerboard-like frame
  const clear = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const bright = (x + y) % 2 === 0;
      clear[idx] = bright ? 220 : 12;
      clear[idx + 1] = bright ? 120 : 15;
      clear[idx + 2] = bright ? 20 : 18;
      clear[idx + 3] = 255;
    }
  }
  const clearEst = estimateHazeFromRGBA(clear, w, h);
  assert.equal(clearEst.band, 'low');
  assert.ok(clearEst.score < 0.3);
});

test('auto filter targets scale upward with haze score and smoothAirlight interpolates', () => {
  const low = computeAutoFilterTargets(0.1);
  const high = computeAutoFilterTargets(0.9);
  assert.ok(high.dehazeStrength > low.dehazeStrength);
  assert.ok(high.contrast > low.contrast);
  assert.ok(high.sharpen > low.sharpen);
  assert.equal(classifyHazeBand(0.2), 'low');
  assert.equal(classifyHazeBand(0.45), 'medium');
  assert.equal(classifyHazeBand(0.75), 'high');

  const smoothed = smoothAirlight([0.5, 0.5, 0.5], [1.0, 1.0, 1.0], 0.2);
  assert.ok(Math.abs(smoothed[0] - 0.6) < 0.001);
});
