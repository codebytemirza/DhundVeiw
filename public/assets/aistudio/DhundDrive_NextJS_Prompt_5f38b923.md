# DhundDrive: Next.js Fog and Smoke Driving Assistant (PWA) — Build Prompt

You are a senior full-stack and computer-vision engineer. Build a production-quality, **fully client-side, offline-capable** Next.js web app (installable PWA) that runs on Android and iPhone browsers. The phone is mounted on a dashboard; the app uses the rear camera to improve visibility in fog and smoke, detects potholes using **classical computer vision (no model training)**, optionally detects vehicles and people with a YOLO26 ONNX model the user supplies, and warns the driver.

Do not ask me questions. Make sensible decisions, state assumptions briefly in the README, and build everything.

---

## 1. Tech stack (fixed)

- Next.js 15, App Router, TypeScript (strict), Tailwind CSS.
- `output: 'export'` (static export) so it deploys to Netlify, Vercel or Cloudflare Pages. No backend, no API routes, no database.
- Computer vision: `@techstark/opencv-js` (OpenCV.js). **Self-host** the opencv.js/wasm files in `/public/vendor/` (copy them with a postinstall script). No CDN at runtime.
- Optional object detection: `onnxruntime-web` (WebGPU first, WASM fallback). **Self-host** its wasm files in `/public/vendor/ort/` and set `ort.env.wasm.wasmPaths` to it. `numThreads = 1` unless cross-origin isolation is available.
- Filters: custom WebGL (raw WebGL, no heavy library) fragment shaders.
- Heavy processing runs in **Web Workers** so the UI stays smooth. Use `createImageBitmap` and transferable objects. No per-frame allocations in hot paths.
- State: Zustand. Persistent settings in `localStorage` (try/catch every access). Large binaries (the ONNX model) in IndexedDB (use `idb-keyval`).
- PWA: manifest plus a service worker (Serwist or a small hand-written one) that precaches the app shell and all `/vendor/*` assets, and runtime-caches anything else. After the first online visit the app must work with **airplane mode on**.

## 2. Project structure

```
app/
  layout.tsx, page.tsx, globals.css
components/
  CameraStage.tsx        // video + GL canvas + overlay canvas, fit: contain
  Hud.tsx                // FPS, haze level, counts, alert banner
  ControlSheet.tsx       // bottom sheet: sliders, presets, toggles
  DisclaimerGate.tsx     // first-launch safety screen
  ModelManager.tsx       // pick .onnx, store in IndexedDB, class names
lib/
  gl/dehaze.ts           // WebGL pipeline + shaders
  cv/worker.ts           // OpenCV.js worker (CLAHE, pothole pipeline)
  cv/pothole.ts          // pure pipeline functions + types
  cv/tracker.ts          // IoU tracker + temporal confirmation
  ai/yolo.worker.ts      // ONNX inference worker
  ai/yoloParse.ts        // output parsing + NMS
  alerts.ts              // beep, speech, vibration, throttling
  settings.ts            // zustand store, presets, persistence
  haze.ts                // haze-level estimator
public/
  manifest.webmanifest, sw.js (or generated), icons/, vendor/
README.md
```

## 3. Camera and runtime behaviour

- `getUserMedia` with `facingMode: { ideal: 'environment' }`, ideal 1280x720, no audio. `playsInline`, `muted`. Handle permission denied and no-camera errors with clear UI.
- Start only after a user tap (needed for iOS audio and camera). Create the `AudioContext` inside that tap.
- Request Screen Wake Lock, re-acquire on `visibilitychange`.
- Landscape-friendly, fullscreen, safe-area insets respected.
- **Test mode:** a "Load video file" button that plays a local road video through the same pipeline, so I can develop without driving.
- Downscale rule: display canvas max 960 px wide. CV pipeline runs on a 320x180 (configurable) downscaled copy. AI runs on its own letterboxed square input.
- Adaptive performance: measure frame time; if FPS < 15 automatically lower AI size (640 → 416 → 320) and CV resolution, and show a small "performance mode" badge. Target: filter 25+ fps, pothole CV 10+ fps, YOLO 5+ fps on a mid-range phone.

## 4. Visibility filters (WebGL, real time)

Implement one multi-pass shader pipeline with these controls (all sliders, live):

1. **Dehaze** using Dark Channel Prior: per-pixel dark channel over a small window (separable min filter in two passes), atmospheric light estimated from the brightest 0.1% dark-channel pixels (computed on a tiny downscaled copy, smoothed over time), transmission `t = 1 - w * dark/A` with floor 0.2, then `J = (I - A)/t + A`. Optional guided/box-filter refinement of `t` to avoid halos.
2. **CLAHE-like local contrast** (do a lightweight shader approximation; OpenCV CLAHE is used only on the CV copy).
3. **Contrast, brightness, gamma, saturation.**
4. **Unsharp mask** sharpening.
5. **Fog-lamp tint** (warm yellow shift that suppresses blue scatter).
6. **Night/smoke boost** (shadow lift without blowing highlights).
7. **Auto mode:** `lib/haze.ts` estimates haze level (mean dark channel + low global contrast) each 500 ms and smoothly drives dehaze strength, contrast and sharpening. Show "Haze: Low/Medium/High" in the HUD.

Presets: **Dhund (fog)**, **Dhuan (smoke)**, **Raat (night)**, **Barish (rain)**, **Off**. Each preset sets all sliders. A "Compare" button (press and hold) shows the raw feed.

## 5. Pothole detection using classical computer vision (NO machine learning, NO training)

Run in the OpenCV worker on the downscaled **filtered** frame (after dehaze), only inside a **road ROI**:

**ROI:** a trapezoid in the lower part of the frame (default: bottom 45% of the image, narrowing toward the horizon; user-adjustable with two sliders: horizon height and road width). Draw it faintly in debug mode.

**Pipeline per frame:**
1. Convert to gray, apply CLAHE (clipLimit ~2.5, tile 8x8), then bilateral filter or Gaussian blur (edge-preserving).
2. Estimate the local road baseline brightness (large Gaussian blur or median of the ROI). Compute a **darkness map** = baseline minus pixel (pothole interiors and water-filled holes are usually darker than surrounding asphalt).
3. Threshold the darkness map adaptively (Otsu on the ROI, or adaptive Gaussian threshold) to get candidate blobs.
4. Compute Canny edges inside the ROI (auto thresholds from the median). Edge density around a blob boundary is a key cue: real potholes have a strong, irregular rim.
5. Morphology: open then close with an elliptical kernel scaled to resolution; fill holes.
6. `findContours`. For each contour compute: area (min/max scaled by vertical position for perspective: blobs near the bottom may be larger), solidity (area/hull area), aspect ratio, ellipse-fit residual, mean darkness vs a **surrounding ring** (dilated contour minus contour), edge density on the rim, and internal texture variance.
7. **Reject** shadows (soft gradient edges, very large area, touches ROI side borders), road markings (very high brightness, thin elongated shapes), manhole covers (very regular circular with strong uniform texture, optional toggle), and tiny noise.
8. Score each candidate 0 to 1 as a weighted sum of the cues above. Weights are constants in `pothole.ts`, exposed as a "Sensitivity" slider that shifts the threshold.
9. **Temporal confirmation** (`tracker.ts`): simple IoU tracker; a pothole is "confirmed" only after it appears in at least N of the last M frames (default 3 of 5) and is dropped after K missed frames. Smooth the box with an exponential filter. This is what keeps false alarms low.
10. Output: list of `{ id, polygon, bbox, score, distanceBand }` where `distanceBand` (far/mid/near) comes from the vertical position in the frame.

**Visual feedback (colour change on potholes):**
- Fill the confirmed pothole polygon with a translucent colour that depends on distance band: **yellow (far) → orange (mid) → red pulsing (near)**, with a bold outline and label "KHADDA".
- Also tint the road ROI lane slightly green when clear and amber when a pothole is ahead.
- Debug view (toggle): show darkness map, edge map and candidate contours with their scores, so I can tune it.

**Be honest in the UI and README:** this is a heuristic detector, it will miss some potholes and sometimes false-alarm on shadows or patches; the sliders and debug view exist for tuning on real roads. Leave a clean interface (`PotholeDetector` with `detect(frame): Candidate[]`) so a trained model can replace it later.

## 6. Optional object detection (YOLO26, offline, user-supplied model)

- Settings page lets me pick a `.onnx` file once (also support fetching `/model.onnx` if it exists). Store it in IndexedDB; on later launches load it from there with no network.
- Execution providers: `['webgpu', 'wasm']` with graceful fallback and a visible "AI backend: WebGPU/WASM" label.
- Input: letterboxed square (size selectable 320/416/640, must match export), NCHW float32 normalised to 0..1, gray padding 114.
- Output parsing must handle **both**: end-to-end NMS-free `[1, 300, 6]` (`x1,y1,x2,y2,score,class`) and classic `[1, 4+nc, N]` (xywh plus class scores, then NMS at IoU 0.45). Un-letterbox coordinates back to the display canvas.
- Class names: editable list, plus a "COCO" preset. Highlight car, truck, bus, motorcycle, bicycle, person and animals (cow, horse, dog, sheep, cat).
- **Forward-collision style warning:** if a vehicle or person box covers a large fraction of the frame height or area, or grows quickly over consecutive frames, show "AAGE QAREEB!" and play the alert. Keep this simple and clearly labelled as advisory.
- If no model is loaded the app still works fully (filters plus pothole CV).

## 7. Alerts

- `alerts.ts`: WebAudio beeps (distinct tones: pothole, close object), `speechSynthesis` short voice phrases (language follows UI language), `navigator.vibrate` where supported. Per-alert cooldown (default 1.5 s) and hysteresis so it does not spam. Master mute and volume.
- Alert text examples: "Aage khadda hai", "Gaari qareeb hai", "Dhund bohat zyada, ehtiyat karein".

## 8. UI/UX

- Mobile-first, dark, high-contrast, large tap targets. Camera view fills the screen; HUD at top (FPS, haze level, AI backend, pothole count); collapsible bottom sheet for controls (tabs: Filters, Potholes, AI Model, Alerts, About).
- Language toggle: English and Urdu (RTL support for Urdu labels, Roman Urdu as a third option). Put all strings in one i18n file.
- **DisclaimerGate** on first launch (and stored acknowledgement): this is an assistive visual aid, not a safety system or ADAS; slow down in fog; mount the phone, never hold it while driving; the developer is not responsible for decisions made using it.
- Settings persistence, "Reset to defaults", and an "Export/Import settings" JSON option.

## 9. Offline and deployment

- Everything needed at runtime is served from the same origin. Service worker must precache `/vendor/**` (OpenCV and ONNX Runtime wasm) and the app shell, and runtime-cache with a cache-first strategy plus versioning.
- The README must include: how to run (`npm i`, `npm run dev`, `npm run build`), HTTPS requirement for camera, deploy steps for Netlify/Vercel/Cloudflare Pages, how to "Add to Home Screen" on Android and iPhone, how to verify offline mode, and how to export a YOLO26 ONNX (`yolo export model=yolo26n.pt format=onnx imgsz=416`).
- Known browser limits to document: iOS Safari WebGPU availability, camera stops when the screen locks or the app is backgrounded, audio needs a user gesture, vibration unsupported on iOS.

## 10. Quality bar and milestones

Build in this order and make sure each milestone runs before moving on:

1. Project scaffold, PWA shell, camera stage, HUD, controls sheet, disclaimer, i18n.
2. WebGL dehaze pipeline, presets, auto haze mode, compare button, test-video mode.
3. OpenCV worker and the full pothole pipeline with tracker, colour overlays and debug view.
4. YOLO26 ONNX worker, model manager, alerts, adaptive performance.
5. Offline service worker, README, lint and type-check clean (`tsc --noEmit`, `next lint`, `next build` all pass).

Acceptance checks: works on Chrome Android and Safari iOS; no console errors; no memory growth over 10 minutes (free all `cv.Mat` objects, reuse buffers); UI never freezes; works offline after first load; every slider changes the picture live.

Deliver complete, runnable code for every file (no placeholders, no "TODO", no pseudo-code), plus the final README.
