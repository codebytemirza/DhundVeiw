import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const vendorDir = path.join(root, 'public', 'vendor');
const ortDir = path.join(vendorDir, 'ort');

fs.mkdirSync(ortDir, { recursive: true });

// 1. Self-host OpenCV.js (embedded WASM single-file build)
const cvSrc = path.join(root, 'node_modules', '@techstark', 'opencv-js', 'dist', 'opencv.js');
const cvDest = path.join(vendorDir, 'opencv.js');

if (fs.existsSync(cvSrc)) {
  fs.copyFileSync(cvSrc, cvDest);
  const sizeMb = (fs.statSync(cvDest).size / (1024 * 1024)).toFixed(2);
  console.log(`[copy-vendor] Copied opencv.js (${sizeMb} MB) -> public/vendor/opencv.js`);
} else {
  console.warn('[copy-vendor] Warning: @techstark/opencv-js/dist/opencv.js not found.');
}

// 2. Self-host ONNX Runtime Web WASM & loader files (WASM + WebGPU JSEP)
const ortSrcDir = path.join(root, 'node_modules', 'onnxruntime-web', 'dist');
const ortFiles = [
  'ort-wasm-simd-threaded.wasm',
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.jsep.wasm',
  'ort-wasm-simd-threaded.jsep.mjs',
];

let copiedOrt = 0;
for (const file of ortFiles) {
  const src = path.join(ortSrcDir, file);
  const dest = path.join(ortDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    copiedOrt += 1;
    const sizeMb = (fs.statSync(dest).size / (1024 * 1024)).toFixed(2);
    console.log(`[copy-vendor] Copied ${file} (${sizeMb} MB) -> public/vendor/ort/${file}`);
  }
}

if (copiedOrt === 0) {
  console.warn('[copy-vendor] Warning: No onnxruntime-web WASM files found.');
}
