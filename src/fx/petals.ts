/**
 * Ash and crimson petals over the sword field. Swipe fast across them and the
 * blade trail cuts them in two.
 */
import { loopWhileVisible } from "../core/env";
import { play } from "../core/audio";

interface Flake {
  x: number; y: number; vx: number; vy: number;
  size: number; angle: number; spin: number; phase: number;
  petal: boolean;
  /** 0 = whole, ±1 = one half of a cut petal. */
  half: -1 | 0 | 1;
  life: number;
}

interface TrailPoint { x: number; y: number; t: number }

export function initPetals(canvas: HTMLCanvasElement, surface: HTMLElement, count: number, active: () => boolean): () => void {
  let w = 0;
  let h = 0;
  const flakes: Flake[] = [];
  const trail: TrailPoint[] = [];
  let lastWhoosh = 0;

  const spawn = (anywhere: boolean): Flake => {
    const petal = Math.random() < 0.38;
    return {
      x: Math.random() * (w || innerWidth) * 1.2,
      y: anywhere ? Math.random() * (h || innerHeight) : -20,
      vx: -14 - Math.random() * 34,
      vy: 16 + Math.random() * 42,
      size: petal ? 4 + Math.random() * 7 : 0.8 + Math.random() * 2,
      angle: Math.random() * 6.28,
      spin: (Math.random() - 0.5) * 2.4,
      phase: Math.random() * 6.28,
      petal,
      half: 0,
      life: 1,
    };
  };

  const draw = (dt: number, time: number) => {
    const ctx = canvas.getContext("2d")!;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (cw !== w || ch !== h) {
      w = cw;
      h = ch;
      // a quarter of the pixels to upload each frame; drawing stays in CSS units
      canvas.width = Math.round(w * 0.6);
      canvas.height = Math.round(h * 0.6);
      flakes.length = 0;
      for (let i = 0; i < count; i++) flakes.push(spawn(true));
    }
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);

    for (let i = flakes.length - 1; i >= 0; i--) {
      const f = flakes[i]!;
      f.x += (f.vx + Math.sin(time * 1.4 + f.phase) * 22) * dt;
      f.y += f.vy * dt;
      f.angle += f.spin * dt;
      if (f.half) {
        f.vy += 320 * dt;
        f.life -= dt * 0.8;
      }
      if (f.y > h + 20 || f.x < -30 || f.life <= 0) {
        if (f.half) flakes.splice(i, 1);
        else Object.assign(f, spawn(false));
        continue;
      }
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.angle);
      ctx.globalAlpha = Math.max(0, f.life) * (f.petal ? 0.9 : 0.5);
      if (f.petal) {
        ctx.scale(1, 0.35 + Math.abs(Math.sin(time * 2 + f.phase)) * 0.65);
        ctx.fillStyle = f.size > 7.5 ? "#c4372f" : "#8e2630";
        ctx.beginPath();
        const s = f.size;
        if (f.half === 0) ctx.ellipse(0, 0, s, s * 0.56, 0, 0, 6.2832);
        else ctx.ellipse(0, f.half * 1.5, s, s * 0.56, 0, f.half > 0 ? 0 : Math.PI, f.half > 0 ? Math.PI : 6.2832);
        ctx.fill();
      } else {
        ctx.fillStyle = "#c6cfe6";
        ctx.fillRect(-f.size / 2, -f.size / 2, f.size, f.size);
      }
      ctx.restore();
    }

    // blade trail: a tapering ribbon that lives for a fifth of a second
    const now = performance.now();
    while (trail.length && now - trail[0]!.t > 200) trail.shift();
    ctx.lineCap = "round";
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1]!;
      const b = trail[i]!;
      const k = 1 - (now - b.t) / 200;
      ctx.strokeStyle = `rgba(160,190,255,${0.22 * k})`;
      ctx.lineWidth = 16 * k;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${0.95 * k})`;
      ctx.lineWidth = 3.5 * k;
      ctx.stroke();
    }
  };

  const cut = (ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    const halves: Flake[] = [];
    for (const f of flakes) {
      if (!f.petal || f.half) continue;
      const t = Math.max(0, Math.min(1, ((f.x - ax) * dx + (f.y - ay) * dy) / len2));
      if (Math.hypot(ax + dx * t - f.x, ay + dy * t - f.y) > f.size + 9) continue;
      const nx = -dy / Math.sqrt(len2);
      const ny = dx / Math.sqrt(len2);
      const base = { ...f, angle: Math.atan2(dy, dx), life: 1 };
      halves.push({ ...base, half: 1, vx: f.vx + nx * 90, vy: ny * 90 - 40, spin: 4 });
      Object.assign(f, base, { half: -1, vx: f.vx - nx * 90, vy: -ny * 90 - 40, spin: -4 });
    }
    flakes.push(...halves);
  };

  let prev: TrailPoint | null = null;
  const move = (e: PointerEvent) => {
    if (!active()) return;
    const r = canvas.getBoundingClientRect();
    const p = { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() };
    if (prev && p.t - prev.t < 80) {
      const speed = Math.hypot(p.x - prev.x, p.y - prev.y) / Math.max(1, p.t - prev.t);
      if (speed > 0.9) {
        if (!trail.length) trail.push(prev);
        trail.push(p);
        cut(prev.x, prev.y, p.x, p.y);
        if (speed > 2.2 && p.t - lastWhoosh > 380) {
          lastWhoosh = p.t;
          play("whoosh");
        }
      }
    }
    prev = p;
  };
  surface.addEventListener("pointermove", move, { passive: true });

  const stop = loopWhileVisible(canvas, draw, active);
  return () => {
    stop();
    surface.removeEventListener("pointermove", move);
    canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
  };
}
