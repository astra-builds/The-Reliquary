/**
 * Prologue: the sealed vault door. Press the seal (or just scroll) and three
 * rune rings turn until they lock, then the door parts down the middle.
 * It never traps anyone: scroll, tap, keyboard and a skip button all get through.
 */
import gsap from "gsap";
import { $, $$ } from "../core/env";
import { play } from "../core/audio";

/** Each ring starts turned by `from` degrees and seats when charge reaches `at`. */
const RINGS = [
  { sel: ".ring-1", from: 152, at: 0.4 },
  { sel: ".ring-2", from: -214, at: 0.68 },
  { sel: ".ring-3", from: 118, at: 0.94 },
  { sel: ".ring-rim", from: -46, at: 1 },
] as const;

export function initGate(onOpen: () => void): { close(): void } {
  const gate = $("[data-gate]");
  const leaves = $$(".leaf", gate);
  const seal = $<HTMLButtonElement>("[data-charge]", gate);
  const progress = $<SVGCircleElement>(".seal-progress", gate);
  const behind = [$("main"), $(".hud"), $(".rail")];
  const ringEls = RINGS.map((r) => $$(r.sel, gate));

  let charge = 0;
  let auto = false;
  let holding = false;
  let fed = 0;
  let locked = 0;
  let open = true;
  let listeners: AbortController | null = null;

  const paint = () => {
    RINGS.forEach((ring, i) => {
      const k = gsap.parseEase("power2.inOut")(Math.min(1, charge / ring.at));
      gsap.set(ringEls[i]!, { rotation: ring.from * (1 - k) });
    });
    progress.style.strokeDashoffset = String(1 - charge);
    gate.style.setProperty("--charge", String(charge));
  };

  const tick = (_t: number, delta: number) => {
    const dt = Math.min(delta / 1000, 0.05);
    const before = charge;
    if (auto || holding) charge += dt * (holding ? 0.85 : 0.68);
    else if (performance.now() - fed > 700) charge -= dt * 0.18;
    charge = gsap.utils.clamp(0, 1, charge);

    const nowLocked = RINGS.filter((r) => charge >= r.at).length;
    if (nowLocked > locked) {
      play("clunk");
      const pulse = $$(`.pulse[data-ring="${Math.min(nowLocked, 3)}"]`, gate);
      gsap.fromTo(pulse, { opacity: 1, scale: 0.99 }, { opacity: 0, scale: 1.035, duration: 0.7, ease: "power2.out" });
    }
    locked = nowLocked;
    if (charge !== before) paint();
    if (charge >= 1) release();
  };

  const release = () => {
    if (!open) return;
    open = false;
    gsap.ticker.remove(tick);
    listeners?.abort();
    play("gong");
    gsap
      .timeline({
        onComplete: () => {
          document.documentElement.classList.remove("gated");
        },
      })
      .to(".gate-copy", { autoAlpha: 0, y: 24, duration: 0.3 })
      .to(seal, { autoAlpha: 0, scale: 1.3, duration: 0.35 }, 0)
      .to(".seam", { scaleY: 1, opacity: 1, duration: 0.45, ease: "power4.in" }, 0)
      .to(".gate-shake", { x: 5, duration: 0.05, yoyo: true, repeat: 7 }, 0.25)
      .add(() => {
        behind.forEach((el) => (el.inert = false));
        onOpen();
      }, 0.55)
      .to(".seam", { scaleX: 24, opacity: 0, duration: 0.7, ease: "power2.out" }, 0.55)
      .to(leaves[0]!, { xPercent: -52, duration: 1.35, ease: "expo.inOut" }, 0.45)
      .to(leaves[1]!, { xPercent: 52, duration: 1.35, ease: "expo.inOut" }, 0.45);
  };

  const arm = () => {
    open = true;
    auto = holding = false;
    charge = locked = 0;
    paint();
    behind.forEach((el) => (el.inert = true));
    listeners = new AbortController();
    const { signal } = listeners;
    seal.addEventListener("pointerdown", () => (holding = true), { signal });
    addEventListener("pointerup", () => (holding = false), { signal });
    // click covers tap, mouse and keyboard activation: once pressed, the ritual completes
    seal.addEventListener("click", () => (auto = true), { signal });
    const feed = (amount: number) => {
      charge = gsap.utils.clamp(0, 1, charge + amount);
      fed = performance.now();
      paint();
    };
    addEventListener("wheel", (e) => feed(Math.min(0.14, Math.abs(e.deltaY) / 1100)), { signal, passive: true });
    let lastY = 0;
    addEventListener("touchstart", (e) => (lastY = e.touches[0]!.clientY), { signal, passive: true });
    addEventListener(
      "touchmove",
      (e) => {
        const y = e.touches[0]!.clientY;
        feed(Math.abs(y - lastY) / 420);
        lastY = y;
      },
      { signal, passive: true },
    );
    addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") skip();
        else if (["ArrowDown", "PageDown", "End"].includes(e.key)) auto = true;
      },
      { signal },
    );
    $("[data-gate-skip]", gate).addEventListener("click", () => skip(), { signal });
    gsap.ticker.add(tick);
    seal.focus({ preventScroll: true });
  };

  const skip = () => {
    if (!open) return;
    open = false;
    gsap.ticker.remove(tick);
    listeners?.abort();
    behind.forEach((el) => (el.inert = false));
    gsap.to(gate, {
      autoAlpha: 0,
      duration: 0.35,
      onComplete: () => {
        document.documentElement.classList.remove("gated");
        gsap.set(gate, { clearProps: "all" });
      },
    });
    onOpen();
  };

  if (document.documentElement.classList.contains("gated")) arm();
  else open = false;

  return {
    close() {
      document.documentElement.classList.add("gated");
      gsap.set([gate, seal, ".gate-copy"], { clearProps: "all" });
      gsap.set(".seam", { scaleX: 1, scaleY: 0, opacity: 0 });
      gsap.set(seal, { xPercent: -50, yPercent: -50 });
      play("clunk");
      gsap.fromTo(leaves[0]!, { xPercent: -52 }, { xPercent: 0, duration: 0.9, ease: "expo.in" });
      gsap.fromTo(leaves[1]!, { xPercent: 52 }, {
        xPercent: 0,
        duration: 0.9,
        ease: "expo.in",
        onComplete: () => {
          play("stamp");
          window.scrollTo({ top: 0, behavior: "instant" });
          arm();
        },
      });
    },
  };
}
