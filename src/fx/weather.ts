/** Rain and forked lightning on 2D canvases. */
import { fitCanvas, loopWhileVisible } from "../core/env";

export function initRain(canvas: HTMLCanvasElement, count: number, active: () => boolean): () => void {
  const drops = Array.from({ length: count }, () => ({
    x: Math.random(),
    y: Math.random(),
    speed: 0.9 + Math.random() * 0.9,
    len: 12 + Math.random() * 26,
  }));
  return loopWhileVisible(
    canvas,
    (dt) => {
      // half resolution: a quarter of the pixels to upload, and rain should be soft
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== w >> 1 || canvas.height !== h >> 1) {
        canvas.width = w >> 1;
        canvas.height = h >> 1;
      }
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(188,196,244,0.4)";
      ctx.lineCap = "round";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const d of drops) {
        d.y += d.speed * dt * 1.25;
        d.x -= d.speed * dt * 0.16;
        if (d.y > 1) {
          d.y -= 1.05;
          d.x = Math.random() * 1.15;
        }
        const x = d.x * w;
        const y = d.y * h;
        ctx.moveTo(x, y);
        ctx.lineTo(x - d.len * 0.13, y + d.len);
      }
      ctx.stroke();
    },
    active,
  );
}

type Point = [number, number];

/** Midpoint displacement: each pass splits every segment and nudges the middle. */
export function jagged(a: Point, b: Point, spread: number, passes = 6): Point[] {
  let pts: Point[] = [a, b];
  for (let p = 0; p < passes; p++) {
    const next: Point[] = [pts[0]!];
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1]!;
      const [x1, y1] = pts[i]!;
      const len = Math.hypot(x1 - x0, y1 - y0) || 1;
      const off = (Math.random() - 0.5) * spread;
      next.push([(x0 + x1) / 2 - ((y1 - y0) / len) * off, (y0 + y1) / 2 + ((x1 - x0) / len) * off], [x1, y1]);
    }
    spread *= 0.54;
    pts = next;
  }
  return pts;
}

export interface Bolts {
  strike(from: Point, to: Point, power?: number): void;
  clear(): void;
  dispose(): void;
}

export function initBolts(canvas: HTMLCanvasElement): Bolts {
  interface Bolt { paths: Point[][]; age: number; ttl: number; power: number }
  let bolts: Bolt[] = [];
  let dirty = false;

  const stroke = (ctx: CanvasRenderingContext2D, pts: Point[], width: number, style: string) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(pts[0]![0], pts[0]![1]);
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopLoop = loopWhileVisible(
    canvas,
    (dt) => {
      const { ctx, w, h } = fitCanvas(canvas);
      ctx.clearRect(0, 0, w, h);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      bolts = bolts.filter((b) => (b.age += dt) < b.ttl);
      for (const b of bolts) {
        const k = 1 - b.age / b.ttl;
        // one dip in brightness, not a strobe
        const a = k * (b.age > 0.07 && b.age < 0.11 ? 0.35 : 1);
        b.paths.forEach((path, i) => {
          const scale = (i === 0 ? 1 : 0.45) * b.power;
          stroke(ctx, path, 22 * scale, `rgba(120,100,255,${0.16 * a})`);
          stroke(ctx, path, 8 * scale, `rgba(160,170,255,${0.45 * a})`);
          stroke(ctx, path, 2.4 * scale, `rgba(245,248,255,${a})`);
        });
      }
      dirty = bolts.length > 0;
    },
    () => dirty,
  );

  return {
    strike(from, to, power = 1) {
      const main = jagged(from, to, Math.hypot(to[0] - from[0], to[1] - from[1]) * 0.28);
      const paths = [main];
      for (let i = 0; i < 5; i++) {
        const [x, y] = main[(Math.random() * main.length * 0.8) | 0]!;
        const reach = 60 + Math.random() * 190;
        paths.push(jagged([x, y], [x + (Math.random() - 0.5) * reach * 2, y + Math.random() * reach], reach * 0.45, 4));
      }
      bolts.push({ paths, age: 0, ttl: 0.42, power });
      dirty = true;
    },
    clear() {
      bolts = [];
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    },
    dispose() {
      stopLoop();
      this.clear();
    },
  };
}
