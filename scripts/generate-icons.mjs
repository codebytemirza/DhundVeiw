import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const iconsDir = path.join(process.cwd(), 'public', 'icons');
fs.mkdirSync(iconsDir, { recursive: true });

// Minimal pure-Node PNG encoder (RGBA, 8-bit, no external deps)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, lo = 0, hi = 255) {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

function blendPixel(rgba, w, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= w) return;
  const idx = (y * w + x) * 4;
  if (idx + 3 >= rgba.length) return;
  const srcA = Math.max(0, Math.min(1, a));
  const dstA = rgba[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  rgba[idx] = clamp((r * srcA + rgba[idx] * dstA * (1 - srcA)) / outA);
  rgba[idx + 1] = clamp((g * srcA + rgba[idx + 1] * dstA * (1 - srcA)) / outA);
  rgba[idx + 2] = clamp((b * srcA + rgba[idx + 2] * dstA * (1 - srcA)) / outA);
  rgba[idx + 3] = clamp(outA * 255);
}

/**
 * Draw the DhundDrive emblem: deep slate-obsidian field, amber fog-beam horizon,
 * road perspective trapezoid, and crisp center lane dashes.
 * For maskable icons, safeScale shrinks the glyph into the central 72% circle.
 */
function renderIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  const safeScale = maskable ? 0.68 : 0.88;

  for (let y = 0; y < size; y++) {
    const v = y / (size - 1);
    for (let x = 0; x < size; x++) {
      const u = x / (size - 1);
      // Base dark obsidian gradient
      const bgR = 11 + v * 7;
      const bgG = 14 + v * 8;
      const bgB = 19 + v * 10;

      // Subtle rounded-square mask only for non-maskable icons
      let cornerAlpha = 1;
      if (!maskable) {
        const radius = size * 0.22;
        const dx = Math.max(radius - x, 0, x - (size - 1 - radius));
        const dy = Math.max(radius - y, 0, y - (size - 1 - radius));
        const dist = Math.hypot(dx, dy);
        if (dist > radius) cornerAlpha = Math.max(0, 1 - (dist - radius));
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = clamp(bgR);
      rgba[idx + 1] = clamp(bgG);
      rgba[idx + 2] = clamp(bgB);
      rgba[idx + 3] = clamp(cornerAlpha * 255);

      // Subtle fog-lamp amber radial glow at horizon
      const hx = (u - 0.5) / safeScale;
      const hy = (v - 0.44) / safeScale;
      const glow = Math.exp(-(hx * hx * 6.5 + hy * hy * 14));
      if (glow > 0.01 && cornerAlpha > 0) {
        blendPixel(rgba, size, x, y, 245, 165, 36, glow * 0.38 * cornerAlpha);
      }

      // Inner glyph normalized coordinates (-0.5..0.5 centered)
      const gx = (u - 0.5) / safeScale;
      const gy = (v - 0.5) / safeScale;

      // Horizon bar
      if (Math.abs(gy + 0.04) < 0.018 && Math.abs(gx) < 0.38) {
        blendPixel(rgba, size, x, y, 245, 180, 65, 0.92 * cornerAlpha);
      }

      // Fog beam rays (top half above horizon)
      if (gy < -0.04 && gy > -0.34) {
        const arc = Math.hypot(gx * 1.1, gy + 0.04);
        if (Math.abs(arc - 0.16) < 0.022 || Math.abs(arc - 0.27) < 0.016) {
          blendPixel(rgba, size, x, y, 250, 200, 95, (arc < 0.2 ? 0.85 : 0.45) * cornerAlpha);
        }
      }

      // Road trapezoid (lower half)
      if (gy >= 0.01 && gy <= 0.38) {
        const t = (gy - 0.01) / 0.37; // 0 at horizon -> 1 at bottom
        const halfW = 0.07 + t * 0.33;
        if (Math.abs(gx) <= halfW) {
          // Asphalt surface
          blendPixel(rgba, size, x, y, 36, 42, 52, 0.95 * cornerAlpha);
          // Crisp amber lane shoulders
          const edgeDist = halfW - Math.abs(gx);
          if (edgeDist < 0.028) {
            blendPixel(rgba, size, x, y, 245, 158, 11, 0.96 * cornerAlpha);
          }
          // Center dashes
          const dashPhase = (t * 3.8) % 1;
          if (Math.abs(gx) < 0.012 + t * 0.012 && dashPhase > 0.22 && dashPhase < 0.72) {
            blendPixel(rgba, size, x, y, 248, 250, 252, 0.92 * cornerAlpha);
          }
        }
      }
    }
  }

  return encodePng(size, size, rgba);
}

const targets = [
  { file: 'pwa-192x192.png', size: 192, maskable: false },
  { file: 'pwa-512x512.png', size: 512, maskable: false },
  { file: 'pwa-maskable-512x512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: true },
];

for (const t of targets) {
  const buf = renderIcon(t.size, t.maskable);
  const dest = path.join(iconsDir, t.file);
  fs.writeFileSync(dest, buf);
  console.log(`[generate-icons] Wrote ${t.file} (${t.size}x${t.size}, ${(buf.length / 1024).toFixed(1)} KB)`);
}

// Crisp matching SVG icon for desktop browser tab
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="28" fill="#0d1016"/>
  <radialGradient id="g" cx="50%" cy="46%" r="44%">
    <stop offset="0%" stop-color="#f5a524" stop-opacity="0.45"/>
    <stop offset="100%" stop-color="#0d1016" stop-opacity="0"/>
  </radialGradient>
  <rect width="128" height="128" rx="28" fill="url(#g)"/>
  <path d="M40 58 A24 24 0 0 1 88 58" fill="none" stroke="#f5c85b" stroke-width="5" stroke-linecap="round"/>
  <path d="M28 58 A36 36 0 0 1 100 58" fill="none" stroke="#f5c85b" stroke-opacity="0.45" stroke-width="4" stroke-linecap="round"/>
  <line x1="18" y1="60" x2="110" y2="60" stroke="#f5b441" stroke-width="4" stroke-linecap="round"/>
  <polygon points="54,66 74,66 108,112 20,112" fill="#232934"/>
  <line x1="54" y1="66" x2="20" y2="112" stroke="#f59e0b" stroke-width="4.5" stroke-linecap="round"/>
  <line x1="74" y1="66" x2="108" y2="112" stroke="#f59e0b" stroke-width="4.5" stroke-linecap="round"/>
  <line x1="64" y1="73" x2="64" y2="83" stroke="#f8fafc" stroke-width="3.5" stroke-linecap="round"/>
  <line x1="64" y1="92" x2="64" y2="106" stroke="#f8fafc" stroke-width="4.5" stroke-linecap="round"/>
</svg>
`;
fs.writeFileSync(path.join(iconsDir, 'icon.svg'), svg);
console.log('[generate-icons] Wrote icon.svg');
