import type { FilterSettings } from '../settings';

const VERTEX_SHADER = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Pass 1: Horizontal separable min of dark channel (min(r,g,b)) + luminance
// Stores: r = min dark channel (horizontal), g = mean luminance (horizontal), b = raw pixel lum
const PASS1_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexelSize;

void main() {
  float minD = 1.0;
  float sumL = 0.0;
  vec3 c0 = texture2D(uTex, vUv).rgb;
  float l0 = dot(c0, vec3(0.299, 0.587, 0.114));

  for (int i = -3; i <= 3; i++) {
    vec2 uv = clamp(vUv + vec2(float(i) * uTexelSize.x * 2.0, 0.0), 0.0, 1.0);
    vec3 c = texture2D(uTex, uv).rgb;
    float d = min(c.r, min(c.g, c.b));
    minD = min(minD, d);
    sumL += dot(c, vec3(0.299, 0.587, 0.114));
  }

  gl_FragColor = vec4(minD, sumL / 7.0, l0, 1.0);
}
`;

// Pass 2: Vertical separable min of dark channel + mean luminance
const PASS2_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uPass1;
uniform vec2 uTexelSize;

void main() {
  float minD = 1.0;
  float sumL = 0.0;
  for (int i = -3; i <= 3; i++) {
    vec2 uv = clamp(vUv + vec2(0.0, float(i) * uTexelSize.y * 2.0), 0.0, 1.0);
    vec2 s = texture2D(uPass1, uv).rg;
    minD = min(minD, s.r);
    sumL += s.g;
  }
  gl_FragColor = vec4(minD, sumL / 7.0, 0.0, 1.0);
}
`;

// Pass 3: Box-filter refinement of dark channel & local mean luminance to suppress halos
const PASS3_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uPass2;
uniform vec2 uTexelSize;

void main() {
  float sumD = 0.0;
  float sumL = 0.0;
  float centerD = texture2D(uPass2, vUv).r;

  // 3x3 weighted box filter (separable-like approximation for mobile speed)
  float totalW = 0.0;
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      vec2 uv = clamp(vUv + vec2(float(x), float(y)) * uTexelSize * 2.5, 0.0, 1.0);
      vec2 s = texture2D(uPass2, uv).rg;
      // Edge-aware weight reduces halo bleed across sky/object boundaries
      float diff = abs(s.r - centerD);
      float w = exp(-diff * 8.0);
      sumD += s.r * w;
      sumL += s.g;
      totalW += w;
    }
  }
  gl_FragColor = vec4(sumD / max(totalW, 0.001), sumL / 25.0, centerD, 1.0);
}
`;

// Pass 4: Final DCP dehaze, local contrast, night/smoke lift, fog tint, unsharp mask
const FINAL_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uDark;
uniform vec2 uTexelSize;
uniform vec3 uAirlight;
uniform float uRaw;
uniform float uDehaze;
uniform float uClahe;
uniform float uHaloRefine;
uniform float uContrast;
uniform float uBrightness;
uniform float uGamma;
uniform float uSaturation;
uniform float uSharpen;
uniform float uFogTint;
uniform float uNightBoost;

void main() {
  // Flip Y once at final screen draw because video/canvas texture origin is top-left
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  vec3 orig = texture2D(uTex, uv).rgb;

  if (uRaw > 0.5) {
    gl_FragColor = vec4(orig, 1.0);
    return;
  }

  vec3 col = orig;

  // 1. Dark Channel Prior dehazing
  vec3 darkSample = texture2D(uDark, uv).rgb;
  float refinedDark = darkSample.r;
  float rawDark = darkSample.b;
  float darkVal = mix(rawDark, refinedDark, uHaloRefine);

  vec3 A = max(uAirlight, vec3(0.32));
  if (uDehaze > 0.005) {
    // Compute normalized dark channel per atmospheric channel
    float dNorm = darkVal / max(A.r, max(A.g, A.b));
    float t = clamp(1.0 - uDehaze * dNorm, 0.2, 1.0);
    vec3 recovered = (col - A) / t + A;
    // Softly blend toward recovered radiance so edge cases stay natural
    col = clamp(mix(col, recovered, clamp(uDehaze * 1.05, 0.0, 1.0)), 0.0, 1.0);
  }

  // 2. Unsharp mask sharpening
  if (uSharpen > 0.005) {
    vec3 blur = (
      texture2D(uTex, clamp(uv + vec2(uTexelSize.x, 0.0), 0.0, 1.0)).rgb +
      texture2D(uTex, clamp(uv - vec2(uTexelSize.x, 0.0), 0.0, 1.0)).rgb +
      texture2D(uTex, clamp(uv + vec2(0.0, uTexelSize.y), 0.0, 1.0)).rgb +
      texture2D(uTex, clamp(uv - vec2(0.0, uTexelSize.y), 0.0, 1.0)).rgb
    ) * 0.25;
    vec3 detail = orig - blur;
    col = clamp(col + detail * (uSharpen * 1.65), 0.0, 1.0);
  }

  // 3. Lightweight CLAHE-like local contrast boost using local mean luminance
  if (uClahe > 0.005) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float localMean = darkSample.g;
    float localGain = 1.0 + uClahe * 1.15;
    float targetLum = clamp(localMean + (lum - localMean) * localGain, 0.0, 1.0);
    // Keep contrast gentle in deep shadows and highlights
    float midWeight = 4.0 * lum * (1.0 - lum);
    float newLum = mix(lum, targetLum, 0.55 + 0.45 * midWeight);
    col = clamp(col * (newLum / max(lum, 0.025)), 0.0, 1.0);
  }

  // 4. Night / smoke shadow lift without blowing out highlights
  if (uNightBoost > 0.005) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float shadowMask = pow(clamp(1.0 - lum, 0.0, 1.0), 2.2);
    float lift = 1.0 + uNightBoost * 1.45 * shadowMask;
    col = clamp(col * lift + vec3(uNightBoost * 0.03 * shadowMask), 0.0, 1.0);
    // Soft highlight roll-off
    col = col / (vec3(1.0) + max(col - vec3(0.85), vec3(0.0)) * (uNightBoost * 0.6));
  }

  // 5. Warm fog-lamp tint (suppresses blue Rayleigh/Mie fog scatter)
  if (uFogTint > 0.005) {
    vec3 tintMult = vec3(
      1.0 + uFogTint * 0.14,
      1.0 + uFogTint * 0.05,
      1.0 - uFogTint * 0.28
    );
    col = clamp(col * tintMult, 0.0, 1.0);
  }

  // 6. Brightness, contrast, gamma, saturation
  col = clamp((col - 0.5) * uContrast + 0.5 + uBrightness, 0.0, 1.0);
  float safeGamma = clamp(uGamma, 0.45, 2.2);
  col = pow(max(col, vec3(0.0001)), vec3(safeGamma));

  float outLum = dot(col, vec3(0.299, 0.587, 0.114));
  col = clamp(mix(vec3(outLum), col, uSaturation), 0.0, 1.0);

  gl_FragColor = vec4(col, 1.0);
}
`;

interface RenderTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  width: number;
  height: number;
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create WebGL shader');
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function createProgram(gl: WebGLRenderingContext, vertSrc: string, fragSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('Failed to create WebGL program');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'Unknown link error';
    gl.deleteProgram(prog);
    throw new Error(info);
  }
  return prog;
}

function createTex(gl: WebGLRenderingContext, w: number, h: number): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error('Failed to create WebGL texture');
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  return tex;
}

function createTarget(gl: WebGLRenderingContext, w: number, h: number): RenderTarget {
  const tex = createTex(gl, w, h);
  const fbo = gl.createFramebuffer();
  if (!fbo) throw new Error('Failed to create framebuffer');
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, width: w, height: h };
}

export class DehazePipeline {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private fallback2d: CanvasRenderingContext2D | null = null;
  private isWebGL = false;

  private quadBuf: WebGLBuffer | null = null;
  private inputTex: WebGLTexture | null = null;
  private progPass1: WebGLProgram | null = null;
  private progPass2: WebGLProgram | null = null;
  private progPass3: WebGLProgram | null = null;
  private progFinal: WebGLProgram | null = null;

  private rt1: RenderTarget | null = null;
  private rt2: RenderTarget | null = null;
  private rt3: RenderTarget | null = null;

  private locPass1: Record<string, WebGLUniformLocation | null> = {};
  private locPass2: Record<string, WebGLUniformLocation | null> = {};
  private locPass3: Record<string, WebGLUniformLocation | null> = {};
  private locFinal: Record<string, WebGLUniformLocation | null> = {};

  private currentW = 0;
  private currentH = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.init();
  }

  public get usingWebGL(): boolean {
    return this.isWebGL;
  }

  private init(): void {
    try {
      const gl = this.canvas.getContext('webgl', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true, // Needed for CV/AI readback & screenshots
        powerPreference: 'high-performance',
      }) as WebGLRenderingContext | null;

      if (!gl) {
        this.fallback2d = this.canvas.getContext('2d');
        this.isWebGL = false;
        return;
      }

      this.gl = gl;
      this.progPass1 = createProgram(gl, VERTEX_SHADER, PASS1_FRAG);
      this.progPass2 = createProgram(gl, VERTEX_SHADER, PASS2_FRAG);
      this.progPass3 = createProgram(gl, VERTEX_SHADER, PASS3_FRAG);
      this.progFinal = createProgram(gl, VERTEX_SHADER, FINAL_FRAG);

      this.quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW,
      );

      this.inputTex = createTex(gl, 64, 36);

      this.locPass1 = {
        uTex: gl.getUniformLocation(this.progPass1, 'uTex'),
        uTexelSize: gl.getUniformLocation(this.progPass1, 'uTexelSize'),
      };
      this.locPass2 = {
        uPass1: gl.getUniformLocation(this.progPass2, 'uPass1'),
        uTexelSize: gl.getUniformLocation(this.progPass2, 'uTexelSize'),
      };
      this.locPass3 = {
        uPass2: gl.getUniformLocation(this.progPass3, 'uPass2'),
        uTexelSize: gl.getUniformLocation(this.progPass3, 'uTexelSize'),
      };
      this.locFinal = {
        uTex: gl.getUniformLocation(this.progFinal, 'uTex'),
        uDark: gl.getUniformLocation(this.progFinal, 'uDark'),
        uTexelSize: gl.getUniformLocation(this.progFinal, 'uTexelSize'),
        uAirlight: gl.getUniformLocation(this.progFinal, 'uAirlight'),
        uRaw: gl.getUniformLocation(this.progFinal, 'uRaw'),
        uDehaze: gl.getUniformLocation(this.progFinal, 'uDehaze'),
        uClahe: gl.getUniformLocation(this.progFinal, 'uClahe'),
        uHaloRefine: gl.getUniformLocation(this.progFinal, 'uHaloRefine'),
        uContrast: gl.getUniformLocation(this.progFinal, 'uContrast'),
        uBrightness: gl.getUniformLocation(this.progFinal, 'uBrightness'),
        uGamma: gl.getUniformLocation(this.progFinal, 'uGamma'),
        uSaturation: gl.getUniformLocation(this.progFinal, 'uSaturation'),
        uSharpen: gl.getUniformLocation(this.progFinal, 'uSharpen'),
        uFogTint: gl.getUniformLocation(this.progFinal, 'uFogTint'),
        uNightBoost: gl.getUniformLocation(this.progFinal, 'uNightBoost'),
      };

      this.isWebGL = true;
    } catch (err) {
      console.warn('[DehazePipeline] WebGL unavailable, using 2D fallback:', err);
      this.fallback2d = this.canvas.getContext('2d');
      this.isWebGL = false;
    }
  }

  private ensureSize(w: number, h: number): void {
    if (w === this.currentW && h === this.currentH) return;
    this.currentW = w;
    this.currentH = h;
    this.canvas.width = w;
    this.canvas.height = h;

    if (!this.gl || !this.isWebGL) return;
    const gl = this.gl;

    // Dark channel computed at 1/2 resolution for fast mobile GPU performance
    const rw = Math.max(64, Math.floor(w * 0.5));
    const rh = Math.max(36, Math.floor(h * 0.5));

    if (this.rt1) {
      gl.deleteFramebuffer(this.rt1.fbo);
      gl.deleteTexture(this.rt1.tex);
    }
    if (this.rt2) {
      gl.deleteFramebuffer(this.rt2.fbo);
      gl.deleteTexture(this.rt2.tex);
    }
    if (this.rt3) {
      gl.deleteFramebuffer(this.rt3.fbo);
      gl.deleteTexture(this.rt3.tex);
    }

    this.rt1 = createTarget(gl, rw, rh);
    this.rt2 = createTarget(gl, rw, rh);
    this.rt3 = createTarget(gl, rw, rh);
  }

  private bindQuad(prog: WebGLProgram): void {
    const gl = this.gl!;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    const posLoc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
  }

  public render(
    source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap,
    srcW: number,
    srcH: number,
    settings: FilterSettings,
    airlight: [number, number, number],
    rawCompare: boolean,
  ): void {
    if (srcW <= 0 || srcH <= 0) return;

    // Downscale rule: display canvas max 960 px wide
    const scale = srcW > 960 ? 960 / srcW : 1;
    const w = Math.max(2, Math.round(srcW * scale));
    const h = Math.max(2, Math.round(srcH * scale));
    this.ensureSize(w, h);

    if (!this.isWebGL || !this.gl || !this.progPass1 || !this.progPass2 || !this.progPass3 || !this.progFinal || !this.rt1 || !this.rt2 || !this.rt3 || !this.inputTex) {
      if (this.fallback2d) {
        this.fallback2d.save();
        if (!rawCompare) {
          this.fallback2d.filter = `contrast(${(settings.contrast * (1 + settings.dehazeStrength * 0.25)).toFixed(2)}) brightness(${(1 + settings.brightness + settings.nightSmokeBoost * 0.2).toFixed(2)}) saturate(${settings.saturation.toFixed(2)})`;
        } else {
          this.fallback2d.filter = 'none';
        }
        this.fallback2d.drawImage(source, 0, 0, w, h);
        this.fallback2d.restore();
      }
      return;
    }

    const gl = this.gl;

    // Upload current frame to reusable input texture
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.inputTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

    const rw = this.rt1.width;
    const rh = this.rt1.height;

    if (!rawCompare && (settings.dehazeStrength > 0.005 || settings.claheLocal > 0.005)) {
      // Pass 1: Horizontal separable min + local mean lum
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.rt1.fbo);
      gl.viewport(0, 0, rw, rh);
      this.bindQuad(this.progPass1);
      gl.uniform1i(this.locPass1.uTex, 0);
      gl.uniform2f(this.locPass1.uTexelSize, 1 / rw, 1 / rh);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // Pass 2: Vertical separable min + local mean lum
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.rt2.fbo);
      gl.viewport(0, 0, rw, rh);
      this.bindQuad(this.progPass2);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.rt1.tex);
      gl.uniform1i(this.locPass2.uPass1, 0);
      gl.uniform2f(this.locPass2.uTexelSize, 1 / rw, 1 / rh);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // Pass 3: Edge-aware box filter refinement
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.rt3.fbo);
      gl.viewport(0, 0, rw, rh);
      this.bindQuad(this.progPass3);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.rt2.tex);
      gl.uniform1i(this.locPass3.uPass2, 0);
      gl.uniform2f(this.locPass3.uTexelSize, 1 / rw, 1 / rh);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // Pass 4: Final composite to screen canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    this.bindQuad(this.progFinal);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.inputTex);
    gl.uniform1i(this.locFinal.uTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.rt3.tex);
    gl.uniform1i(this.locFinal.uDark, 1);

    gl.uniform2f(this.locFinal.uTexelSize, 1 / w, 1 / h);
    gl.uniform3f(this.locFinal.uAirlight, airlight[0], airlight[1], airlight[2]);
    gl.uniform1f(this.locFinal.uRaw, rawCompare ? 1.0 : 0.0);
    gl.uniform1f(this.locFinal.uDehaze, settings.dehazeStrength);
    gl.uniform1f(this.locFinal.uClahe, settings.claheLocal);
    gl.uniform1f(this.locFinal.uHaloRefine, settings.haloRefine);
    gl.uniform1f(this.locFinal.uContrast, settings.contrast);
    gl.uniform1f(this.locFinal.uBrightness, settings.brightness);
    gl.uniform1f(this.locFinal.uGamma, settings.gamma);
    gl.uniform1f(this.locFinal.uSaturation, settings.saturation);
    gl.uniform1f(this.locFinal.uSharpen, settings.sharpen);
    gl.uniform1f(this.locFinal.uFogTint, settings.fogLampTint);
    gl.uniform1f(this.locFinal.uNightBoost, settings.nightSmokeBoost);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  public dispose(): void {
    if (!this.gl) return;
    const gl = this.gl;
    if (this.quadBuf) gl.deleteBuffer(this.quadBuf);
    if (this.inputTex) gl.deleteTexture(this.inputTex);
    if (this.rt1) {
      gl.deleteFramebuffer(this.rt1.fbo);
      gl.deleteTexture(this.rt1.tex);
    }
    if (this.rt2) {
      gl.deleteFramebuffer(this.rt2.fbo);
      gl.deleteTexture(this.rt2.tex);
    }
    if (this.rt3) {
      gl.deleteFramebuffer(this.rt3.fbo);
      gl.deleteTexture(this.rt3.tex);
    }
    if (this.progPass1) gl.deleteProgram(this.progPass1);
    if (this.progPass2) gl.deleteProgram(this.progPass2);
    if (this.progPass3) gl.deleteProgram(this.progPass3);
    if (this.progFinal) gl.deleteProgram(this.progFinal);
    this.gl = null;
  }
}
