import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyNMS,
  computeLetterbox,
  evaluateCollisionAdvisory,
  parseLogitsAndBoxes,
  parseYoloOutput,
  unletterboxBox,
} from './yoloParse';

test('letterbox and unletterbox round-trip preserves normalized coordinates', () => {
  const meta = computeLetterbox(1280, 720, 416);
  // Center of 416x416 letterboxed image maps to (0.5, 0.5)
  const center = unletterboxBox(208 - 50, 208 - 25, 208 + 50, 208 + 25, meta);
  assert.ok(Math.abs((center.x1 + center.x2) * 0.5 - 0.5) < 0.01);
  assert.ok(Math.abs((center.y1 + center.y2) * 0.5 - 0.5) < 0.01);
});

test('parseYoloOutput parses end-to-end NMS-free [1, 300, 6] format', () => {
  const meta = computeLetterbox(640, 640, 640);
  const data = new Float32Array(300 * 6);
  // Detection 0: car at [100, 200, 300, 420], score 0.91, class 2
  data[0] = 100;
  data[1] = 200;
  data[2] = 300;
  data[3] = 420;
  data[4] = 0.91;
  data[5] = 2;
  // Detection 1: low confidence ignored
  data[6] = 10;
  data[7] = 10;
  data[8] = 50;
  data[9] = 50;
  data[10] = 0.12;
  data[11] = 0;

  const res = parseYoloOutput(data, [1, 300, 6], meta, ['person', 'bicycle', 'car'], 0.4);
  assert.equal(res.length, 1);
  assert.equal(res[0].label, 'car');
  assert.equal(res[0].isHazardClass, true);
  assert.ok(Math.abs(res[0].x1 - 100 / 640) < 0.005);
});

test('parseLogitsAndBoxes parses Hugging Face YOLO26n dual outputs (logits + pred_boxes)', () => {
  const meta = computeLetterbox(640, 640, 640);
  const numQ = 5;
  const numC = 3;
  const logits = new Float32Array(numQ * numC).fill(-8);
  const boxes = new Float32Array(numQ * 4);
  // Query 0: strong car logit (+2.5 => sigmoid ~ 0.924) centered at (0.5, 0.5)
  logits[0 * numC + 2] = 2.5;
  boxes[0] = 0.5;
  boxes[1] = 0.5;
  boxes[2] = 0.3;
  boxes[3] = 0.25;

  const res = parseLogitsAndBoxes(
    logits,
    [1, numQ, numC],
    boxes,
    [1, numQ, 4],
    meta,
    ['person', 'bicycle', 'car'],
    0.4,
  );
  assert.equal(res.length, 1);
  assert.equal(res[0].label, 'car');
  assert.equal(res[0].isHazardClass, true);
  assert.ok(res[0].score > 0.9);
  assert.ok(Math.abs(res[0].x1 - 0.35) < 0.005);
  assert.ok(Math.abs(res[0].x2 - 0.65) < 0.005);
});

test('parseYoloOutput parses classic [1, 4+nc, N] format and applies NMS', () => {
  const meta = computeLetterbox(416, 416, 416);
  const nc = 3;
  const n = 10;
  const data = new Float32Array((4 + nc) * n);
  // Candidate 0 & 1 overlap heavily (same class 0 = person)
  const setBox = (i: number, cx: number, cy: number, w: number, h: number, cls: number, score: number) => {
    data[0 * n + i] = cx;
    data[1 * n + i] = cy;
    data[2 * n + i] = w;
    data[3 * n + i] = h;
    data[(4 + cls) * n + i] = score;
  };
  setBox(0, 200, 200, 80, 140, 0, 0.88);
  setBox(1, 204, 202, 82, 138, 0, 0.72); // suppressed by NMS
  setBox(2, 350, 120, 40, 40, 2, 0.65); // kept

  const res = parseYoloOutput(data, [1, 4 + nc, n], meta, ['person', 'bicycle', 'car'], 0.4, 0.45);
  assert.equal(res.length, 2);
  assert.equal(res[0].label, 'person');
  assert.equal(res[1].label, 'car');
});

test('applyNMS keeps non-overlapping and different-class detections', () => {
  const kept = applyNMS([
    { x1: 0.1, y1: 0.1, x2: 0.4, y2: 0.4, score: 0.9, classId: 2, label: 'car', isHazardClass: true },
    { x1: 0.11, y1: 0.11, x2: 0.41, y2: 0.41, score: 0.8, classId: 2, label: 'car', isHazardClass: true },
    { x1: 0.11, y1: 0.11, x2: 0.41, y2: 0.41, score: 0.7, classId: 0, label: 'person', isHazardClass: true },
  ]);
  assert.equal(kept.length, 2);
});

test('evaluateCollisionAdvisory fires on large or rapidly growing vehicle box', () => {
  const close = evaluateCollisionAdvisory(
    [{ x1: 0.2, y1: 0.3, x2: 0.8, y2: 0.9, score: 0.9, classId: 2, label: 'car', isHazardClass: true }],
    0.05,
  );
  assert.equal(close.advisory.active, true);
  assert.equal(close.advisory.label, 'car');

  const far = evaluateCollisionAdvisory(
    [{ x1: 0.45, y1: 0.45, x2: 0.52, y2: 0.52, score: 0.9, classId: 2, label: 'car', isHazardClass: true }],
    0.005,
  );
  assert.equal(far.advisory.active, false);
});
