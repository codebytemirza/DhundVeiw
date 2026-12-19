# DhundDrive — Offline Fog & Smoke Driving Assistant (PWA)

DhundDrive is a **100% client-side, offline-capable** Progressive Web App for Android and iOS browsers. Mounted on your dashboard, it uses the rear camera to enhance road visibility in fog, smoke, rain, and low light using a custom multi-pass WebGL Dark Channel Prior pipeline, detects potholes using **classical computer vision (OpenCV.js, no ML training)**, and optionally runs a user-supplied **YOLO26 ONNX** model locally in the browser for vehicle/person alerts.

> **Architecture note:** To provide zero-config static deployment on Vercel while staying compatible with this workspace's Vite + React 19 toolchain, DhundDrive is structured as a static **Vite + React + TypeScript + Tailwind CSS v4** PWA with `vercel.json` preconfigured (`dist/` static output, no backend, no API routes, no database, and no external CDNs at runtime).

---

## Features

- **Real-time WebGL Dehaze Pipeline (`src/lib/gl/dehaze.ts`)**
  - Multi-pass Dark Channel Prior (separable horizontal/vertical min filter + edge-aware box refinement to reduce halos).
  - Smoothed atmospheric light estimation (`src/lib/haze.ts`) from brightest dark-channel pixels every 500 ms.
  - Lightweight CLAHE-like local contrast, unsharp mask sharpening, warm fog-lamp tint (suppresses blue scatter), night/smoke shadow lift, contrast, brightness, gamma, and saturation.
  - Presets: **Dhund (Fog)**, **Dhuan (Smoke)**, **Raat (Night)**, **Barish (Rain)**, **Off**, plus **Auto haze tuning**.
  - Press-and-hold **Hold Raw** compare button.
- **Classical Pothole Detection (`src/lib/cv/pothole.ts`, `tracker.ts`, `worker.ts`)**
  - Runs off the main thread in a Web Worker using self-hosted `/vendor/opencv.js` with reusable `cv.Mat` buffers (zero per-frame allocations/leaks).
  - Road ROI trapezoid (adjustable Horizon Height & Road Width sliders).
  - Grayscale → CLAHE → Gaussian smooth → baseline subtraction **darkness map** → threshold → Canny auto edges → elliptical open/close morphology → `findContours`.
  - Scores candidates by darkness vs surrounding ring, Canny rim edge density, solidity, internal texture variance, and shape naturalness.
  - Rejects bright lane markings, elongated stripes, large/side-border shadows, tiny noise, and optional circular manhole covers.
  - Temporal confirmation via IoU tracker (`N` of last `M` frames) with exponential box smoothing.
  - Colour-coded overlays: **yellow (FAR)** → **orange (MID)** → **red pulsing (NEAR)** with `KHADDA` label, plus subtle lane tint and Debug View (Contours / Darkness Map / Edge Map).
  - Exposes a clean `PotholeDetector` interface so a trained model can replace it later.
- **Optional Offline YOLO26 ONNX Detection (`src/lib/ai/yolo.worker.ts`, `yoloParse.ts`)**
  - Pick any local `.onnx` file once (or place one at `public/model.onnx`) — stored in **IndexedDB** via `idb-keyval` for offline reuse.
  - Uses self-hosted `/vendor/ort/` WASM files (`numThreads = 1` unless cross-origin isolated), preferring **WebGPU** with automatic **WASM** fallback.
  - Parses both end-to-end NMS-free `[1, 300, 6]` and classic `[1, 4+nc, N]` (with NMS IoU 0.45) outputs.
  - Editable class names list + COCO preset, highlighting vehicles, people, and animals.
  - Advisory forward-collision warning (**AAGE QAREEB!**) on large or rapidly growing boxes.
- **Alerts, i18n, & Persistence**
  - WebAudio distinct tones, `speechSynthesis`, and Android vibration with per-alert cooldown and hysteresis (`src/lib/alerts.ts`).
  - Languages: **English**, **Roman Urdu**, and **Urdu (RTL)** (`src/lib/i18n.ts`).
  - First-launch **DisclaimerGate**, Screen Wake Lock (re-acquired on `visibilitychange`), Test Mode (local video file + synthetic foggy road pattern), adaptive performance mode (FPS < 15), and JSON Export/Import settings.
- **Offline PWA (`public/manifest.webmanifest`, `public/sw.js`)**
  - Precaches the app shell, icons, and `/vendor/*` OpenCV/ONNX Runtime WASM files. Works in **airplane mode** after the first online visit.

---

## Local Development

```bash
npm install
npm run dev      # starts on http://localhost:3000
npm run lint     # tsc --noEmit
npm run build    # copies vendor assets + builds dist/
```

The `postinstall` and `prebuild` scripts automatically run `scripts/copy-vendor.mjs` to copy `@techstark/opencv-js` and `onnxruntime-web` WASM binaries into `public/vendor/`.

To regenerate the PNG/SVG PWA icons:

```bash
npm run generate-icons
```

Run unit tests:

```bash
npx --yes tsx --test src/lib/cv/tracker.test.ts src/lib/ai/yoloParse.test.ts src/lib/haze.test.ts src/lib/settings.test.ts
```

---

## Deploy to Vercel (Zero Config)

This repository includes `vercel.json` configured for static Vite deployment with proper `application/wasm` MIME types, Service Worker headers, immutable `/vendor/*` caching, and `Permissions-Policy: camera=(self)`.

1. Push the project to GitHub, GitLab, or Bitbucket.
2. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
3. Confirm settings (auto-detected from `vercel.json`):
   - **Framework Preset:** Vite
   - **Install Command:** `npm install` (runs `postinstall` → copies `/vendor/*` assets)
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Click **Deploy**. Vercel automatically serves the app over **HTTPS**, which is required by Android Chrome and iOS Safari for rear camera access and Service Workers.

### Also deployable on Netlify / Cloudflare Pages
- **Netlify:** Build command `npm run build`, publish directory `dist`.
- **Cloudflare Pages:** Build command `npm run build`, output directory `dist`.

---

## Install as App ("Add to Home Screen")

- **Android (Chrome):** Open the HTTPS site → tap the in-app **Install App** button (or browser menu → **Install app / Add to Home screen**).
- **iPhone / iPad (Safari):** Open the HTTPS site in Safari → tap **Share** → **Add to Home Screen**.

### Verify Offline Mode
1. Visit the deployed HTTPS URL online once and wait a few seconds so the Service Worker caches `/vendor/opencv.js` and `/vendor/ort/*`.
2. Open **Controls → About** and confirm **Offline assets cached: 5/5** (if lower, tap **Cache Offline Assets**).
3. Turn on **Airplane Mode** and reopen DhundDrive — the interface, WebGL filters, OpenCV pothole detector, and any IndexedDB-stored `.onnx` model continue working with zero network.

---

## Built-in & Downloadable YOLO26n ONNX Models

DhundDrive ships with a real **YOLO26n FP32 ONNX model (`public/model.onnx`, 9.4 MB)** sourced from `onnx-community/yolo26n-ONNX` (`pixel_values` `[1, 3, 640, 640]` → `logits [1, 300, 80]` + `pred_boxes [1, 300, 4]`). It auto-loads and caches in **IndexedDB** on first launch so object detection works out of the box and offline.

Inside **Controls → AI Model**, you can also:
- Download smaller **YOLO26n Compact (FP16, 4.8 MB)** or **YOLO26n Lite (INT8, 2.7 MB)** variants with a live progress bar.
- Download any custom direct `.onnx` URL into IndexedDB.
- Tap **Save `.onnx`** to download the active model file to your device.
- Pick a local `.onnx` file exported yourself:

```bash
# Export end-to-end or classic ONNX at matching input size (320, 416, or 640)
yolo export model=yolo26n.pt format=onnx imgsz=416
```

The worker automatically detects fixed input shapes (e.g., `640×640`) and supports Ultralytics `[1, 300, 6]`, classic `[1, 4+nc, N]`, and Hugging Face dual-output (`logits` + `pred_boxes`) ONNX graphs.

---

## Honesty Note & Known Browser Limits

- **Heuristic detector:** Classical pothole detection is **not** machine learning and will miss some potholes or trigger false alarms on shadows, tar patches, and puddles. Use the **Sensitivity**, **Horizon height**, **Road ROI width**, and **Debug view** sliders to calibrate on your actual dashboard mount.
- **iOS Safari WebGPU:** WebGPU availability on iOS Safari is limited; `onnxruntime-web` falls back gracefully to single-threaded WASM.
- **Backgrounding / screen lock:** Mobile browsers stop camera streams when the screen locks or the app moves to the background. Screen Wake Lock is requested automatically while active.
- **Audio unlock:** iOS Safari requires a user tap before playing WebAudio alerts (handled automatically when tapping Start).
- **Vibration:** `navigator.vibrate` is unsupported on iOS Safari.
- **Safety:** DhundDrive is an assistive visual aid, **not** a certified ADAS or safety system. Always slow down in fog/smoke, mount the phone securely, and watch the road directly.
