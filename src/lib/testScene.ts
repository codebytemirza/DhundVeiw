/**
 * Synthetic foggy highway test scene rendered onto an offscreen canvas.
 * Lets developers and testers exercise the real WebGL dehaze shader,
 * haze estimator, and classical OpenCV pothole detector without a webcam
 * or local video file.
 */
export class SyntheticFogScene {
  public readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  public readonly width = 960;
  public readonly height = 540;
  private time = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D context for test scene');
    this.ctx = ctx;
  }

  public step(dtSec: number): void {
    this.time += Math.min(0.1, Math.max(0, dtSec));
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const horizonY = h * 0.44;
    const cx = w * 0.5;

    // 1. Overcast foggy sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, '#96a0ac');
    sky.addColorStop(0.55, '#b6bfc8');
    sky.addColorStop(1, '#ccd3da');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, horizonY + 4);

    // 2. Distant hazy treeline silhouette
    ctx.fillStyle = '#7e8891';
    for (let i = 0; i < 18; i++) {
      const tx = (i / 17) * w;
      const th = 22 + Math.sin(i * 1.9 + 0.4) * 14 + Math.cos(i * 3.1) * 7;
      ctx.beginPath();
      ctx.arc(tx, horizonY - 2, th, Math.PI, 0);
      ctx.fill();
    }

    // 3. Roadside verges / fields
    const ground = ctx.createLinearGradient(0, horizonY, 0, h);
    ground.addColorStop(0, '#8d928e');
    ground.addColorStop(0.5, '#5b615d');
    ground.addColorStop(1, '#3b403c');
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizonY, w, h - horizonY);

    // 4. Asphalt road trapezoid
    const topHalfW = w * 0.055;
    const botHalfW = w * 0.52;
    const roadGrad = ctx.createLinearGradient(0, horizonY, 0, h);
    roadGrad.addColorStop(0, '#787e85');
    roadGrad.addColorStop(0.35, '#535860');
    roadGrad.addColorStop(1, '#32363c');
    ctx.fillStyle = roadGrad;
    ctx.beginPath();
    ctx.moveTo(cx - topHalfW, horizonY);
    ctx.lineTo(cx + topHalfW, horizonY);
    ctx.lineTo(cx + botHalfW, h);
    ctx.lineTo(cx - botHalfW, h);
    ctx.closePath();
    ctx.fill();

    // Subtle road shoulder lines
    ctx.strokeStyle = 'rgba(228, 224, 210, 0.72)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - topHalfW + 3, horizonY);
    ctx.lineTo(cx - botHalfW + 38, h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + topHalfW - 3, horizonY);
    ctx.lineTo(cx + botHalfW - 38, h);
    ctx.stroke();

    // Moving dashed centerline (perspective projection)
    ctx.fillStyle = 'rgba(242, 240, 232, 0.85)';
    const dashCount = 7;
    const scroll = (this.time * 0.9) % 1;
    for (let i = 0; i < dashCount; i++) {
      const z0 = (i + scroll) / dashCount;
      const z1 = Math.min(1, z0 + 0.075);
      // Perspective mapping: t = z^2.1
      const p0 = Math.pow(z0, 2.2);
      const p1 = Math.pow(z1, 2.2);
      const y0 = horizonY + (h - horizonY) * p0;
      const y1 = horizonY + (h - horizonY) * p1;
      const hw0 = 1.5 + p0 * 6;
      const hw1 = 1.5 + p1 * 6;
      ctx.beginPath();
      ctx.moveTo(cx - hw0, y0);
      ctx.lineTo(cx + hw0, y0);
      ctx.lineTo(cx + hw1, y1);
      ctx.lineTo(cx - hw1, y1);
      ctx.closePath();
      ctx.fill();
    }

    // 5. Roadside electric poles moving past
    for (let side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const z = ((i + this.time * 0.45) % 4) / 4;
        const p = Math.pow(z, 2.2);
        const yBase = horizonY + (h - horizonY) * p;
        const xBase = cx + side * (topHalfW + 18 + (botHalfW + 90 - topHalfW - 18) * p);
        const poleH = 26 + p * 230;
        ctx.strokeStyle = `rgba(54, 58, 64, ${0.35 + p * 0.55})`;
        ctx.lineWidth = Math.max(2, 1.5 + p * 7);
        ctx.beginPath();
        ctx.moveTo(xBase, yBase);
        ctx.lineTo(xBase, yBase - poleH);
        ctx.stroke();
      }
    }

    // 6. Approaching realistic dark potholes with rough asphalt rims inside the road ROI
    const potholeSpecs = [
      { laneOffset: -0.24, speed: 0.24, phase: 0.08, rx: 32, ry: 12 },
      { laneOffset: 0.2, speed: 0.24, phase: 0.58, rx: 38, ry: 14 },
    ];

    for (const ph of potholeSpecs) {
      const z = (ph.phase + this.time * ph.speed) % 1;
      // Keep visible inside road perspective region
      if (z < 0.25 || z > 0.98) continue;
      const p = Math.pow(z, 1.9);
      const y = horizonY + (h - horizonY) * (0.14 + 0.86 * p);
      const roadHalfAtY = topHalfW + (botHalfW - topHalfW) * ((y - horizonY) / (h - horizonY));
      const x = cx + ph.laneOffset * roadHalfAtY;
      const scale = 0.42 + p * 1.15;

      // Cracked rim highlight (gives Canny strong irregular rim)
      ctx.save();
      ctx.translate(x, y);
      ctx.beginPath();
      const lobes = 14;
      for (let k = 0; k <= lobes; k++) {
        const ang = (k / lobes) * Math.PI * 2;
        const jitter = 0.82 + 0.22 * Math.sin(k * 2.7 + ph.phase * 10);
        const px = Math.cos(ang) * ph.rx * scale * jitter;
        const py = Math.sin(ang) * ph.ry * scale * jitter;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#0d0f13';
      ctx.fill();
      ctx.strokeStyle = 'rgba(170, 174, 180, 0.55)';
      ctx.lineWidth = Math.max(1.5, 2.2 * scale);
      ctx.stroke();

      // Inner dark depression texture
      ctx.beginPath();
      ctx.ellipse(0, -1 * scale, ph.rx * scale * 0.65, ph.ry * scale * 0.55, 0.08, 0, Math.PI * 2);
      ctx.fillStyle = '#050608';
      ctx.fill();
      ctx.restore();
    }

    // 7. Distant lead vehicle silhouette with faint warm tail lights
    const carZ = 0.42 + Math.sin(this.time * 0.35) * 0.06;
    const carP = Math.pow(carZ, 1.8);
    const carY = horizonY + (h - horizonY) * (0.04 + 0.42 * carP);
    const carW = 54 + carP * 58;
    const carH = 38 + carP * 40;
    const carX = cx - carW * 0.5 + 16;

    // Car body
    ctx.fillStyle = '#2d333b';
    ctx.fillRect(carX, carY - carH * 0.62, carW, carH * 0.5);
    ctx.fillStyle = '#384049';
    ctx.beginPath();
    ctx.moveTo(carX + carW * 0.14, carY - carH * 0.62);
    ctx.lineTo(carX + carW * 0.25, carY - carH);
    ctx.lineTo(carX + carW * 0.75, carY - carH);
    ctx.lineTo(carX + carW * 0.86, carY - carH * 0.62);
    ctx.closePath();
    ctx.fill();
    // Tail lights
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(carX + 4, carY - carH * 0.48, carW * 0.2, 6);
    ctx.fillRect(carX + carW * 0.8 - 4, carY - carH * 0.48, carW * 0.2, 6);

    // 8. Heavy atmospheric fog veil (Koschmieder fog model look — so DCP dehazing makes dramatic visible improvement!)
    const fogGrad = ctx.createLinearGradient(0, horizonY - 40, 0, h);
    fogGrad.addColorStop(0, 'rgba(204, 212, 220, 0.72)');
    fogGrad.addColorStop(0.42, 'rgba(198, 206, 214, 0.56)');
    fogGrad.addColorStop(1, 'rgba(190, 198, 206, 0.34)');
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, 0, w, h);

    // Soft drifting fog wisps (smooth radial gradients without artificial hard edges)
    for (let i = 0; i < 4; i++) {
      const fx = ((i * 290 + this.time * (28 + i * 7)) % (w + 420)) - 210;
      const fy = horizonY + 12 + i * 52;
      ctx.save();
      ctx.translate(fx, fy);
      ctx.scale(2.8, 0.72);
      const rg = ctx.createRadialGradient(0, 0, 10, 0, 0, 95);
      rg.addColorStop(0, 'rgba(218, 224, 230, 0.22)');
      rg.addColorStop(1, 'rgba(218, 224, 230, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, 95, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
