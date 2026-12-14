/**
 * The vault burns away into vellum. A single full-screen triangle: a noise
 * texture thresholded against progress, with a charred, glowing rim.
 */
import { getFx } from "./gl";

const VS = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FS = `#version 300 es
precision mediump float;
uniform sampler2D uNoise;
uniform vec2 uRes;
uniform float uP;
uniform vec3 uPaper;
out vec4 color;

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 q = vec2(uv.x * uRes.x / uRes.y, uv.y);
  float n = texture(uNoise, q * 0.9).r * 0.62 + texture(uNoise, q * 2.7 + 0.37).r * 0.2;
  // fire starts low and climbs, led by the middle of the floor
  float field = n + distance(vec2(uv.x, uv.y * 0.9), vec2(0.5, 0.0)) * 0.62;
  float front = uP * 1.72 - 0.08;
  float d = field - front;

  if (d < 0.0) { color = vec4(uPaper, 1.0); return; }
  if (d < 0.012) { color = vec4(1.0, 0.93, 0.66, 1.0); return; }
  if (d < 0.045) {
    float k = (d - 0.012) / 0.033;
    color = vec4(mix(vec3(1.0, 0.52, 0.08), vec3(0.34, 0.05, 0.01), k), 1.0);
    return;
  }
  if (d < 0.085) { color = vec4(0.055, 0.03, 0.02, 1.0); return; }
  // scorch and heat bleeding ahead of the flame
  float glow = (1.0 - smoothstep(0.085, 0.24, d)) * step(0.001, uP);
  color = vec4(vec3(0.5, 0.16, 0.02) * glow * 0.55, glow * 0.62);
}`;

export interface Burn {
  set(progress: number): void;
  dispose(): void;
}

export function createBurn(paper: readonly [number, number, number]): Burn | null {
  const fx = getFx();
  if (!fx) return null;
  const { gl } = fx;
  const program = fx.program(VS, FS);
  const u = fx.uniforms(program, ["uNoise", "uRes", "uP", "uPaper"]);
  const vao = gl.createVertexArray()!;
  let noise: WebGLTexture | null = null;
  let progress = 0;

  const image = new Image();
  image.src = "/art/noise.webp";
  void image.decode().then(() => {
    noise = fx.texture(image, true);
    fx.request();
  });

  const layer = {
    z: 2,
    visible: false,
    draw() {
      if (!noise) return;
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, noise);
      gl.uniform1i(u.uNoise, 0);
      gl.uniform2f(u.uRes, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform1f(u.uP, progress);
      gl.uniform3f(u.uPaper, paper[0] / 255, paper[1] / 255, paper[2] / 255);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    },
  };
  const remove = fx.add(layer);

  return {
    set(p) {
      progress = p;
      const visible = p > 0.001 && p < 0.999;
      if (visible || layer.visible) fx.request();
      layer.visible = visible;
    },
    dispose() {
      remove();
      if (noise) gl.deleteTexture(noise);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
    },
  };
}
