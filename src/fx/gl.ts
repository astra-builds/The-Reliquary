/**
 * One WebGL2 context for the whole page. Effects register as layers on a single
 * fixed canvas that is hidden, and costs nothing, whenever no layer is visible.
 */
export interface Layer {
  z: number;
  visible: boolean;
  draw(gl: WebGL2RenderingContext): void;
}

export interface Fx {
  readonly gl: WebGL2RenderingContext;
  /** Canvas size in CSS pixels, and the backing-store ratio. */
  width: number;
  height: number;
  dpr: number;
  add(layer: Layer): () => void;
  /** Redraw on the next tick. Cheap to call repeatedly. */
  request(): void;
  program(vertex: string, fragment: string): WebGLProgram;
  texture(source: TexImageSource, repeat?: boolean): WebGLTexture;
  uniforms<K extends string>(program: WebGLProgram, names: readonly K[]): Record<K, WebGLUniformLocation | null>;
}

import gsap from "gsap";

let instance: Fx | null | undefined;

export function getFx(): Fx | null {
  if (instance !== undefined) return instance;
  const canvas = document.querySelector<HTMLCanvasElement>("canvas.fx");
  const gl = canvas?.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
  if (!canvas || !gl) return (instance = null);

  const layers = new Set<Layer>();
  let dirty = false;

  const fx: Fx = {
    gl,
    width: 0,
    height: 0,
    dpr: 1,
    add(layer) {
      layers.add(layer);
      return () => {
        layers.delete(layer);
        fx.request();
      };
    },
    request() {
      dirty = true;
    },
    program(vs, fs) {
      const compile = (type: number, src: string) => {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
          throw new Error(gl.getShaderInfoLog(shader) ?? "shader failed to compile");
        }
        return shader;
      };
      const program = gl.createProgram()!;
      gl.attachShader(program, compile(gl.VERTEX_SHADER, vs));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getProgramInfoLog(program) ?? "program failed to link");
      }
      return program;
    },
    texture(source, repeat = false) {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return tex;
    },
    uniforms(program, names) {
      return Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, n)])) as Record<
        (typeof names)[number],
        WebGLUniformLocation | null
      >;
    },
  };

  const resize = () => {
    fx.width = window.innerWidth;
    fx.height = window.innerHeight;
    fx.dpr = Math.min(window.devicePixelRatio || 1, fx.width < 900 ? 1.5 : 1.25);
    canvas.width = Math.round(fx.width * fx.dpr);
    canvas.height = Math.round(fx.height * fx.dpr);
    fx.request();
  };
  resize();
  window.addEventListener("resize", resize);

  let shown = false;
  gsap.ticker.add(() => {
    if (!dirty) return;
    dirty = false;
    const visible = [...layers].filter((l) => l.visible).sort((a, b) => a.z - b.z);
    if (visible.length === 0) {
      if (shown) canvas.style.display = "none";
      shown = false;
      return;
    }
    if (!shown) canvas.style.display = "block";
    shown = true;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const layer of visible) layer.draw(gl);
  });

  // If the driver drops the context, fall back to the plain DOM transitions.
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    canvas.style.display = "none";
  });
  canvas.addEventListener("webglcontextrestored", () => window.location.reload());

  return (instance = fx);
}
