import gsap from "gsap";

const root = document.documentElement;
const STILL_KEY = "reliquary:still";

export const isStill = (): boolean => root.classList.contains("still");

export function setStill(still: boolean): void {
  root.classList.toggle("still", still);
  root.classList.toggle("motion", !still);
  try {
    localStorage.setItem(STILL_KEY, still ? "1" : "0");
  } catch {
    /* storage can be unavailable; the choice then lasts for this visit */
  }
}

export const isCompact = (): boolean => matchMedia("(max-width: 900px), (max-aspect-ratio: 4/5)").matches;

/** Weak or small devices get fewer particles and lower canvas resolution. */
export const isLite = (): boolean =>
  isCompact() ||
  (navigator.hardwareConcurrency ?? 8) <= 4 ||
  ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;

export function $<T extends Element = HTMLElement>(selector: string, scope: ParentNode = document): T {
  const el = scope.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element: ${selector}`);
  return el;
}

export const $$ = <T extends Element = HTMLElement>(selector: string, scope: ParentNode = document): T[] =>
  Array.from(scope.querySelectorAll<T>(selector));

/**
 * Runs `frame` on GSAP's ticker only while `el` is on screen, the tab is visible
 * and `active()` says there is something to draw.
 */
export function loopWhileVisible(el: Element, frame: (dt: number, time: number) => void, active: () => boolean = () => true): () => void {
  let onScreen = false;
  let running = false;
  const tick = (time: number, delta: number) => {
    if (active()) frame(Math.min(delta / 1000, 0.05), time);
  };
  const sync = () => {
    const want = onScreen && !document.hidden;
    if (want === running) return;
    running = want;
    if (want) gsap.ticker.add(tick);
    else gsap.ticker.remove(tick);
  };
  const io = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1]!.isIntersecting;
    sync();
  });
  io.observe(el);
  document.addEventListener("visibilitychange", sync);
  return () => {
    io.disconnect();
    document.removeEventListener("visibilitychange", sync);
    onScreen = false;
    sync();
  };
}

/** Sizes a 2D canvas to its CSS box. Resolution is capped at 1x: these are soft effects. */
export function fitCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return { ctx: canvas.getContext("2d")!, w, h };
}

/** Run expensive setup (GL context, shaders, texture uploads) when the page is quiet. */
export function whenIdle(fn: () => void, timeout = 1200): () => void {
  if ("requestIdleCallback" in window) {
    const id = requestIdleCallback(fn, { timeout });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 200);
  return () => clearTimeout(id);
}

/** Scroll distance a sticky stage stays put, in percent of the stage height. */
export function stuckUnits(section: HTMLElement): number {
  const stage = $(".stage", section);
  return ((section.offsetHeight - stage.offsetHeight) / stage.offsetHeight) * 100;
}

/** Length of the shared scroll window between a section and the one it overlaps, in the same units. */
export function overlapUnits(next: HTMLElement): number {
  const stageH = $("#draw .stage").offsetHeight;
  return ((-parseFloat(getComputedStyle(next).marginTop) - stageH) / stageH) * 100;
}
