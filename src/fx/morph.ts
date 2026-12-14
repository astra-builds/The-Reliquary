/**
 * Relics that come apart and re-form. Each relic image is sampled into a point
 * cloud; switching relics morphs one cloud into the next on the GPU. Enchantments
 * reuse a slice of the same points as flames, frost, sparks or drawn-in motes.
 */
import gsap from "gsap";
import { getFx } from "./gl";

const VS = `#version 300 es
precision highp float;
in vec2 aFrom;
in vec2 aTo;
in vec4 aColorFrom;
in vec4 aColorTo;
in vec4 aSeed;
uniform vec4 uRect;
uniform vec2 uView;
uniform float uMix;
uniform float uTime;
uniform float uAlpha;
uniform float uAura;
uniform float uDpr;
uniform int uEnchant;
uniform vec3 uTint;
uniform vec3 uPointer;
out vec4 vColor;

void main() {
  float t = clamp((uMix - aSeed.x * 0.34) / 0.66, 0.0, 1.0);
  float e = t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
  float burst = sin(t * 3.14159);

  vec2 c = mix(aFrom, aTo, e) - 0.5;
  float ang = burst * (aSeed.y - 0.28) * 4.6;
  c = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * c * (1.0 + burst * (aSeed.z * aSeed.z) * 0.85);
  vec2 px = uRect.xy + (c + 0.5) * uRect.zw;
  px += vec2(sin(uTime * 1.3 + aSeed.y * 40.0), cos(uTime * 1.1 + aSeed.x * 40.0)) * (0.7 + burst * 7.0);

  float emitter = step(0.86, aSeed.z) * step(0.5, float(uEnchant)) * step(0.001, uAura);
  float life = fract(uTime * (0.22 + aSeed.y * 0.3) + aSeed.w);
  float unit = uRect.w;
  float lit_up = 1.0;               // tempest motes only exist while they arc
  if (emitter > 0.0) {
    if (uEnchant == 1) {          // ember: licks upward
      px += vec2(sin(life * 9.0 + aSeed.x * 20.0) * unit * 0.022, -life * life * unit * 0.3);
    } else if (uEnchant == 2) {   // rime: sheds and settles
      px += vec2((aSeed.x - 0.5) * unit * 0.16 * life + sin(life * 6.0 + aSeed.w * 30.0) * 7.0, life * unit * 0.2);
    } else if (uEnchant == 3) {   // tempest: arcs that snap in and out
      float step12 = floor(uTime * 12.0 + aSeed.w * 9.0);
      float on = step(0.7, fract(sin(step12 * 12.9898 + aSeed.y * 78.233) * 43758.5453));
      lit_up = on;
      px += (vec2(fract(aSeed.y * 91.7 + step12 * 0.37), fract(aSeed.x * 47.3 + step12 * 0.61)) - 0.5) * unit * 0.17 * on;
    } else {                      // hollow: the room is drawn into it
      float a = aSeed.x * 6.2831 + life * 3.2;
      px += vec2(cos(a), sin(a)) * (1.0 - life) * unit * 0.3;
    }
  }

  vec2 d = px - uPointer.xy;
  float dist = length(d);
  px += d / max(dist, 1.0) * smoothstep(130.0, 0.0, dist) * uPointer.z * (26.0 + aSeed.w * 48.0);

  vec4 base = mix(aColorFrom, aColorTo, e);
  vec3 lit = base.rgb * 1.2 + 0.03;
  lit = mix(lit, uTint, burst * step(0.55, aSeed.z) * 0.85);
  if (emitter > 0.0) {
    float a = sin(life * 3.14159) * uAura * base.a * lit_up * 0.82;
    vColor = vec4(uTint * a, a * 0.2);            // nearly additive
  } else {
    float spark = step(0.985, aSeed.w) * burst;
    float a = base.a * uAlpha;
    vColor = vec4(mix(lit, vec3(1.0), spark) * a, a * (1.0 - spark));
  }

  vec2 clip = px / uView * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  gl_PointSize = (emitter > 0.0 ? 1.2 + (1.0 - life) * 2.2 : 2.1 + burst * aSeed.y * 2.0) * uDpr;
}`;

const FS = `#version 300 es
precision mediump float;
in vec4 vColor;
out vec4 color;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  if (dot(d, d) > 0.25) discard;
  color = vColor;
}`;

export interface Cloud {
  /** x,y pairs in 0..1 of the display box. */
  pos: Float32Array;
  color: Uint8Array;
}

/** Samples an image drawn at `size`, tilted and centred in a box, exactly as the DOM shows it. */
export function sampleCloud(
  img: HTMLImageElement,
  box: { w: number; h: number },
  size: { w: number; h: number },
  tilt: number,
  count: number,
): Cloud {
  const { w: boxW, h: boxH } = box;
  const scale = 300 / Math.max(boxW, boxH);
  const w = Math.max(1, Math.round(boxW * scale));
  const h = Math.max(1, Math.round(boxH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.translate(w / 2, h / 2);
  ctx.rotate((tilt * Math.PI) / 180);
  ctx.drawImage(img, (-size.w * scale) / 2, (-size.h * scale) / 2, size.w * scale, size.h * scale);
  const data = ctx.getImageData(0, 0, w, h).data;

  const solid: number[] = [];
  for (let i = 0; i < w * h; i++) if (data[i * 4 + 3]! > 60) solid.push(i);

  const pos = new Float32Array(count * 2);
  const color = new Uint8Array(count * 4);
  if (solid.length === 0) return { pos, color };
  for (let n = 0; n < count; n++) {
    const i = solid[(Math.random() * solid.length) | 0]!;
    pos[n * 2] = ((i % w) + Math.random()) / w;
    pos[n * 2 + 1] = (Math.floor(i / w) + Math.random()) / h;
    color.set(data.subarray(i * 4, i * 4 + 4), n * 4);
  }
  return { pos, color };
}

export interface Morph {
  readonly count: number;
  /** Animated by the caller with GSAP, then `request()` to draw. */
  state: { mix: number; alpha: number; aura: number; time: number };
  setRect(x: number, y: number, w: number, h: number): void;
  show(cloud: Cloud): void;
  to(cloud: Cloud): void;
  setEnchant(index: number, tint: readonly [number, number, number]): void;
  setPointer(x: number, y: number): void;
  setVisible(visible: boolean): void;
  tick(dt: number): void;
  dispose(): void;
}

export function createMorph(count: number): Morph | null {
  const fx = getFx();
  if (!fx) return null;
  const { gl } = fx;
  const program = fx.program(VS, FS);
  const u = fx.uniforms(program, [
    "uRect", "uView", "uMix", "uTime", "uAlpha", "uAura", "uDpr", "uEnchant", "uTint", "uPointer",
  ]);

  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  const attr = (name: string, size: number, type: number, normalized: boolean) => {
    const buffer = gl.createBuffer()!;
    const loc = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, type, normalized, 0, 0);
    return buffer;
  };
  const buffers = {
    from: attr("aFrom", 2, gl.FLOAT, false),
    to: attr("aTo", 2, gl.FLOAT, false),
    colorFrom: attr("aColorFrom", 4, gl.UNSIGNED_BYTE, true),
    colorTo: attr("aColorTo", 4, gl.UNSIGNED_BYTE, true),
    seed: attr("aSeed", 4, gl.FLOAT, false),
  };
  const upload = (buffer: WebGLBuffer, data: ArrayBufferView) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  };
  upload(buffers.seed, Float32Array.from({ length: count * 4 }, Math.random));
  gl.bindVertexArray(null);

  const empty: Cloud = { pos: new Float32Array(count * 2), color: new Uint8Array(count * 4) };
  let from: Cloud = empty;
  let to: Cloud = empty;
  const state = { mix: 1, alpha: 0, aura: 0, time: 0 };
  let rect: [number, number, number, number] = [0, 0, 1, 1];
  let enchant = 0;
  let tint: readonly [number, number, number] = [1, 1, 1];
  const pointer = { x: -999, y: -999, strength: 0 };

  const layer = {
    z: 1,
    visible: false,
    draw() {
      if (state.alpha <= 0.002 && state.aura <= 0.002) return;
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.uniform4f(u.uRect, ...rect);
      gl.uniform2f(u.uView, fx.width, fx.height);
      gl.uniform1f(u.uMix, state.mix);
      gl.uniform1f(u.uTime, state.time);
      gl.uniform1f(u.uAlpha, state.alpha);
      gl.uniform1f(u.uAura, state.aura);
      gl.uniform1f(u.uDpr, fx.dpr);
      gl.uniform1i(u.uEnchant, enchant);
      gl.uniform3f(u.uTint, tint[0], tint[1], tint[2]);
      gl.uniform3f(u.uPointer, pointer.x, pointer.y, pointer.strength);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.bindVertexArray(null);
    },
  };
  const remove = fx.add(layer);

  const commit = () => {
    upload(buffers.from, from.pos);
    upload(buffers.colorFrom, from.color);
    upload(buffers.to, to.pos);
    upload(buffers.colorTo, to.color);
    fx.request();
  };

  return {
    count,
    state,
    setRect(x, y, w, h) {
      rect = [x, y, w, h];
      fx.request();
    },
    show(cloud) {
      from = to = cloud;
      state.mix = 1;
      commit();
    },
    to(cloud) {
      // start from wherever the points are now, even if a morph was interrupted
      if (state.mix < 1 && from !== to) {
        const pos = new Float32Array(count * 2);
        const k = gsap.parseEase("power2.inOut")(state.mix);
        for (let i = 0; i < pos.length; i++) pos[i] = from.pos[i]! + (to.pos[i]! - from.pos[i]!) * k;
        from = { pos, color: to.color };
      } else {
        from = to;
      }
      to = cloud;
      state.mix = 0;
      commit();
    },
    setEnchant(index, nextTint) {
      enchant = index;
      tint = nextTint;
      fx.request();
    },
    setPointer(x, y) {
      pointer.x = x;
      pointer.y = y;
      pointer.strength = 1;
    },
    setVisible(visible) {
      if (visible !== layer.visible) {
        layer.visible = visible;
        fx.request();
      }
    },
    tick(dt) {
      if (!layer.visible || (state.alpha <= 0.002 && state.aura <= 0.002)) return;
      state.time += dt;
      pointer.strength *= Math.exp(-dt * 2.2);
      fx.request();
    },
    dispose() {
      remove();
      Object.values(buffers).forEach((b) => gl.deleteBuffer(b));
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    },
  };
}
