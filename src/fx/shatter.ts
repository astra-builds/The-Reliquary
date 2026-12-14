/**
 * The storm breaks like glass: the scene is cut into radial shards around the
 * point of impact and thrown at the camera. The shader composites the same two
 * images the DOM shows (backdrop and spear), so nothing has to be screenshotted,
 * and all motion is one draw call driven by one uniform.
 */
import { getFx } from "./gl";

const VS = `#version 300 es
precision highp float;
in vec2 aPos;
in vec2 aCentroid;
in vec4 aRnd;
in vec3 aBary;
uniform vec2 uView;
uniform vec2 uImpact;
uniform float uP;
out vec2 vUv;
out vec3 vBary;
out vec3 vNormal;
out float vT;
out float vTone;

mat3 rotate(vec3 a, float g) {
  float c = cos(g), s = sin(g), t = 1.0 - c;
  return mat3(
    t*a.x*a.x + c,     t*a.x*a.y + s*a.z, t*a.x*a.z - s*a.y,
    t*a.x*a.y - s*a.z, t*a.y*a.y + c,     t*a.y*a.z + s*a.x,
    t*a.x*a.z + s*a.y, t*a.y*a.z - s*a.x, t*a.z*a.z + c);
}

void main() {
  float delay = distance(aCentroid, uImpact) / length(uView) * 0.34 + aRnd.x * 0.07;
  float t = clamp((uP - 0.14 - delay) / 0.44, 0.0, 1.0);
  float e = t * t;
  vec2 away = normalize(aCentroid - uImpact + 0.001);
  vec3 offset = vec3(away * e * (160.0 + aRnd.y * 520.0), e * (aRnd.z * 1.4 - 0.45) * 760.0);
  offset.y += e * t * uView.y * (0.7 + aRnd.w * 0.8);

  vec3 axis = normalize(aRnd.xyz - 0.5 + 0.001);
  mat3 spin = rotate(axis, e * (1.6 + aRnd.w * 3.8));
  vec3 world = vec3(aCentroid, 0.0) + spin * vec3(aPos - aCentroid, 0.0) + offset;

  float persp = 900.0 / (900.0 - min(world.z, 620.0));
  vec2 screen = (world.xy - uView * 0.5) * persp + uView * 0.5;

  vUv = aPos / uView;
  vBary = aBary;
  vNormal = spin * vec3(0.0, 0.0, 1.0);
  vT = t;
  vTone = aRnd.y;
  vec2 clip = screen / uView * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision mediump float;
in vec2 vUv;
in vec3 vBary;
in vec3 vNormal;
in float vT;
in float vTone;
uniform sampler2D uBg;
uniform sampler2D uSpear;
uniform highp vec2 uView;
uniform highp vec4 uBgRect;
uniform highp vec4 uSpearRect;
uniform highp float uP;
out vec4 color;

void main() {
  // rebuild the DOM scene at this pane's original position
  highp vec2 px = vUv * uView;
  vec3 col = texture(uBg, (px - uBgRect.xy) / uBgRect.zw).rgb;
  col = mix(col, vec3(0.039, 0.035, 0.102), clamp((vUv.y - 0.55) / 0.45, 0.0, 1.0) * 0.82);
  highp vec2 s = (px - uSpearRect.xy) / uSpearRect.zw;
  if (s.x >= 0.0 && s.x <= 1.0 && s.y >= 0.0 && s.y <= 1.0) {
    vec4 spear = texture(uSpear, s);
    col = spear.rgb + col * (1.0 - spear.a);
  }
  float facing = abs(vNormal.z);
  col *= mix(1.0, 0.35 + facing, min(vT * 4.0, 1.0));
  // a hard glint as each pane turns past the light
  float glint = pow(max(dot(normalize(vNormal), normalize(vec3(0.35, -0.55, 0.76))), 0.0), 18.0);
  col += vec3(0.75, 0.8, 1.0) * glint * smoothstep(0.02, 0.2, vT) * 0.9;

  float edge = min(vBary.x, min(vBary.y, vBary.z));
  float line = 1.0 - smoothstep(0.0, fwidth(edge) * 1.15, edge);
  float crack = smoothstep(0.0, 0.07, uP);
  // each pane catches the light a little differently once it has cracked free
  col *= 1.0 + (vTone - 0.5) * 0.22 * crack;
  col = mix(col, vec3(0.86, 0.9, 1.0), line * crack * (0.25 + 0.6 * vTone));

  float alpha = 1.0 - smoothstep(0.7, 1.0, vT);
  color = vec4(col * alpha, alpha);
}`;

const STRIDE = 2 + 2 + 4 + 3;

/** A rectangle in CSS pixels, relative to the viewport. */
export type Rect = readonly [x: number, y: number, w: number, h: number];

export interface Shatter {
  /** Upload the two images once. Bitmaps must have premultiplied alpha. */
  textures(backdrop: ImageBitmap, spear: ImageBitmap): void;
  /** Where those images sit in the DOM, and where the blow lands. */
  layout(view: readonly [number, number], backdrop: Rect, spear: Rect, impact: readonly [number, number]): void;
  set(progress: number): void;
  dispose(): void;
}

export function createShatter(): Shatter | null {
  const fx = getFx();
  if (!fx) return null;
  const { gl } = fx;
  const program = fx.program(VS, FS);
  const u = fx.uniforms(program, ["uView", "uImpact", "uP", "uBg", "uSpear", "uBgRect", "uSpearRect"]);
  const vao = gl.createVertexArray()!;
  const buffer = gl.createBuffer()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  let offset = 0;
  for (const [name, size] of [["aPos", 2], ["aCentroid", 2], ["aRnd", 4], ["aBary", 3]] as const) {
    const loc = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, offset * 4);
    offset += size;
  }
  gl.bindVertexArray(null);

  let images: [WebGLTexture, WebGLTexture] | null = null;
  let bgRect: Rect = [0, 0, 1, 1];
  let spearRect: Rect = [0, 0, 1, 1];
  let count = 0;
  let progress = 0;
  let impact: [number, number] = [0, 0];
  let view: [number, number] = [1, 1];

  const layer = {
    z: 3,
    visible: false,
    draw() {
      if (!images) return;
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, images[1]);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, images[0]);
      gl.uniform1i(u.uBg, 0);
      gl.uniform1i(u.uSpear, 1);
      gl.uniform4f(u.uBgRect, ...(bgRect as [number, number, number, number]));
      gl.uniform4f(u.uSpearRect, ...(spearRect as [number, number, number, number]));
      gl.uniform2f(u.uView, view[0], view[1]);
      gl.uniform2f(u.uImpact, impact[0], impact[1]);
      gl.uniform1f(u.uP, progress);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      gl.bindVertexArray(null);
    },
  };
  const remove = fx.add(layer);

  function build(w: number, h: number, ix: number, iy: number): Float32Array {
    const rings = [0, 0.045, 0.1, 0.18, 0.29, 0.43, 0.61, 0.83, 1.12, 1.6];
    const sectors = 17;
    const diag = Math.hypot(w, h);
    // jitter is stored per lattice point so neighbouring shards share edges exactly
    const lattice = rings.map((r, i) =>
      Array.from({ length: sectors }, (_, j) => {
        const a = ((j + (i ? (Math.random() - 0.5) * 0.75 : 0)) / sectors) * Math.PI * 2;
        const rr = r * diag * (i ? 1 + (Math.random() - 0.5) * 0.34 : 0);
        return [ix + Math.cos(a) * rr, iy + Math.sin(a) * rr] as const;
      }),
    );
    const out: number[] = [];
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < sectors; j++) {
        const k = (j + 1) % sectors;
        const a = lattice[i]![j]!;
        const b = lattice[i + 1]![j]!;
        const c = lattice[i + 1]![k]!;
        const d = lattice[i]![k]!;
        const xs = [a[0], b[0], c[0], d[0]];
        const ys = [a[1], b[1], c[1], d[1]];
        if (Math.max(...xs) < 0 || Math.min(...xs) > w || Math.max(...ys) < 0 || Math.min(...ys) > h) continue;
        const cx = (a[0] + b[0] + c[0] + d[0]) / 4;
        const cy = (a[1] + b[1] + c[1] + d[1]) / 4;
        const rnd = [Math.random(), Math.random(), Math.random(), Math.random()];
        const push = (p: readonly [number, number], bary: [number, number, number]) =>
          out.push(p[0], p[1], cx, cy, ...(rnd as [number, number, number, number]), ...bary);
        // the shared diagonal a-c gets a raised barycentric so it is never drawn as a crack
        push(a, [1, 1, 0]);
        push(b, [0, 1, 0]);
        push(c, [0, 1, 1]);
        push(a, [1, 0, 1]);
        push(c, [0, 1, 1]);
        push(d, [0, 0, 1]);
      }
    }
    return new Float32Array(out);
  }

  const release = () => images?.forEach((t) => gl.deleteTexture(t));

  return {
    textures(backdrop, spear) {
      release();
      images = [fx.texture(backdrop), fx.texture(spear)];
    },
    layout(size, backdrop, spear, at) {
      view = [size[0], size[1]];
      impact = [at[0], at[1]];
      bgRect = backdrop;
      spearRect = spear;
      const data = build(size[0], size[1], at[0], at[1]);
      count = data.length / STRIDE;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    },
    set(p) {
      progress = p;
      const visible = p > 0.001 && p < 0.999 && images !== null && count > 0;
      if (visible || layer.visible) fx.request();
      layer.visible = visible;
    },
    dispose() {
      remove();
      release();
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    },
  };
}
