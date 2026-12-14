/**
 * Act I: the draw. Dolly in on the swordsman, cut to the hands, flash, the world
 * becomes an ink painting, the blade cuts the paper and the two halves fall away
 * to reveal Act II underneath.
 */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { $, $$, isCompact, isLite, isStill, overlapUnits, stuckUnits, whenIdle } from "../core/env";
import { play } from "../core/audio";
import { initPetals } from "../fx/petals";

/** Entrance played once the gate opens. */
export function playIntro(): void {
  if (isStill()) return;
  const title = $("#title");
  const split = SplitText.create(title, { type: "words,chars", charsClass: "char" });
  gsap
    .timeline({ defaults: { ease: "expo.out" }, onComplete: () => split.revert() })
    .from(".sky-wrap", { scale: 1.16, duration: 2.6 }, 0)
    .from(".ronin-wrap", { autoAlpha: 0, y: 40, duration: 1.8 }, 0.15)
    .from(split.chars, { yPercent: 70, autoAlpha: 0, rotationX: -70, duration: 1.3, stagger: 0.055 }, 0.3)
    .fromTo(title, { fontWeight: 250 }, { fontWeight: 720, duration: 1.9, ease: "power2.inOut" }, 0.3)
    .from(".hero-copy > *", { y: 26, autoAlpha: 0, duration: 1, stagger: 0.12 }, 1.05);
}

/**
 * Paints the two halves of the cut ink sheet once. Moving a finished canvas is
 * free for the compositor; moving a clip-pathed stack of images is not.
 */
async function paintHalves(stage: HTMLElement): Promise<void> {
  const frame = $(".ink .ink-frame", stage);
  const [figure, stroke] = [$<HTMLImageElement>(".ink-figure", frame), $<HTMLImageElement>(".ink-stroke", frame)];
  const paper = new Image();
  paper.src = "/art/paper.webp";
  await Promise.all([figure.decode(), stroke.decode(), paper.decode()]);
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  // the frame's layout box, ignoring the zoom tween's transform
  const box = [frame.offsetLeft, frame.offsetTop, frame.offsetWidth, frame.offsetHeight] as const;
  $$<HTMLCanvasElement>("canvas.half", stage).forEach((canvas, i) => {
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext("2d")!;
    c.beginPath();
    if (i === 0) {
      c.moveTo(0, 0);
      c.lineTo(w, 0);
      c.lineTo(w, h * 0.22);
      c.lineTo(0, h * 0.72);
    } else {
      c.moveTo(0, h * 0.72);
      c.lineTo(w, h * 0.22);
      c.lineTo(w, h);
      c.lineTo(0, h);
    }
    c.closePath();
    c.save();
    c.clip();
    const k = Math.max(w / paper.naturalWidth, h / paper.naturalHeight);
    c.drawImage(paper, (w - paper.naturalWidth * k) / 2, (h - paper.naturalHeight * k) / 2, paper.naturalWidth * k, paper.naturalHeight * k);
    c.drawImage(figure, ...box);
    c.drawImage(stroke, ...box);
    // the hot edge of the cut, half of which the clip keeps
    for (const [width, style] of [[16, "rgba(185,52,44,0.45)"], [8, "#b9342c"], [3, "#fff"]] as const) {
      c.strokeStyle = style;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(0, h * 0.72);
      c.lineTo(w, h * 0.22);
      c.stroke();
    }
    c.restore();
  });
}

export function initDraw(): () => void {
  const section = $("#draw");
  const stage = $(".stage", section);
  const petals = $<HTMLCanvasElement>(".petals", section);
  let progress = 0;
  let splitAt = 1;

  const stopPetals = initPetals(petals, stage, isLite() ? 30 : 64, () => !isStill() && progress < splitAt * 0.42);

  // The cut runs from 72% of the left edge to 22% of the right; keep the glowing
  // line on that exact diagonal at any aspect ratio.
  const measureCut = () => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    stage.style.setProperty("--cut-len", `${Math.hypot(w, h * 0.5)}px`);
    stage.style.setProperty("--cut-angle", `${Math.atan2(-h * 0.5, w)}rad`);
  };
  measureCut();
  addEventListener("resize", measureCut);

  if (isStill()) {
    return () => {
      stopPetals();
      removeEventListener("resize", measureCut);
    };
  }

  // decode the hidden shots ahead of the cut so no frame waits on them
  const cancelWarm = whenIdle(() => {
    for (const img of $$<HTMLImageElement>(".insert img, .ink img", stage)) void img.decode().catch(() => {});
    void paintHalves(stage).catch(() => {});
  });

  const ctx = gsap.context(() => {
    const U = stuckUnits(section);
    const S = U - overlapUnits($("#blade")); // everything before the split
    const at = (f: number) => f * S;
    splitAt = S / U;

    // ink arc revealed as a wedge sweeping round the painted crescent
    const strokes = $$(".ink-stroke", stage);
    const sweep = { a: 168 };
    const wedge = () => {
      const pts = ["49% 56%"];
      for (let i = 0; i <= 12; i++) {
        const rad = ((168 + ((sweep.a - 168) * i) / 12) * Math.PI) / 180;
        pts.push(`${(49 + Math.cos(rad) * 90).toFixed(2)}% ${(56 + Math.sin(rad) * 160).toFixed(2)}%`);
      }
      const clip = `polygon(${pts.join(",")})`;
      for (const s of strokes) s.style.clipPath = clip;
    };
    wedge();

    const cues: [number, () => void][] = [
      [at(0.4), () => play("clunk")],
      [at(0.645), () => play("shing")],
      [at(0.905), () => play("whoosh")],
    ];
    let last = 0;

    const tl = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: { trigger: section, start: "top top", end: "bottom bottom", scrub: 0.5 },
      onUpdate() {
        const t = tl.time();
        progress = t / U;
        for (const [when, cue] of cues) if (last < when && t >= when) cue();
        last = t;
      },
    });

    // 1: the camera moves in on the swordsman
    tl.fromTo(".sky, .halo", { scale: 1 }, { scale: 1.28, duration: at(0.42), ease: "power1.in" }, 0)
      .fromTo(".ronin-cam", { scale: 1, xPercent: 0, yPercent: 0 }, { scale: isCompact() ? 1.8 : 2.05, xPercent: isCompact() ? 5 : 2, yPercent: isCompact() ? -5 : -6, duration: at(0.42), ease: "power1.inOut" }, 0)
      .fromTo(".title-wrap", { yPercent: 0, scale: 1, autoAlpha: 1 }, { yPercent: -55, scale: 1.18, autoAlpha: 0, duration: at(0.2), ease: "power1.in" }, at(0.02))
      .fromTo(".hero-copy-wrap", { y: 0, autoAlpha: 1 }, { y: 60, autoAlpha: 0, duration: at(0.09) }, 0)
      .fromTo(".mist-back", { scale: 1, xPercent: 0 }, { scale: 1.6, xPercent: -6, duration: at(0.42) }, 0)
      .fromTo(".mist-front", { scale: 1, autoAlpha: 0.45 }, { scale: 2.6, autoAlpha: 0.08, duration: at(0.42), ease: "power1.in" }, 0)
      .fromTo(".fg-l", { scale: 1, xPercent: 0 }, { scale: 3, xPercent: -320, duration: at(0.36), ease: "power2.in" }, 0)
      .fromTo(".fg-r", { scale: 1, xPercent: 0 }, { scale: 3, xPercent: 320, duration: at(0.36), ease: "power2.in" }, at(0.02))
      .fromTo(".bar", { scaleY: 0 }, { scaleY: 1, duration: at(0.14), ease: "power2.out" }, at(0.08))
      .fromTo(".shade", { autoAlpha: 0 }, { autoAlpha: 1, duration: at(0.09), ease: "power2.in" }, at(0.33));

    // 2: insert shot — the thumb on the guard, then along the steel
    tl.set(".draw-world", { autoAlpha: 0 }, at(0.42))
      .set(".insert", { autoAlpha: 1 }, at(0.42))
      .fromTo(".hands-frame", { scale: isCompact() ? 1.35 : 2.1, xPercent: isCompact() ? 2 : 7, yPercent: -3 }, { scale: 1.06, xPercent: 0, yPercent: 0, duration: at(0.27), ease: "power1.inOut" }, at(0.42))
      .fromTo(".hands-frame img", { opacity: 0.2 }, { opacity: 1, duration: at(0.07) }, at(0.42))
      .fromTo(".l1 span", { yPercent: 115 }, { yPercent: 0, duration: at(0.05), ease: "power3.out" }, at(0.45))
      .to(".l1 span", { yPercent: -115, duration: at(0.035), ease: "power3.in" }, at(0.535))
      .fromTo(".l2 span", { yPercent: 115 }, { yPercent: 0, duration: at(0.05), ease: "power3.out" }, at(0.575))
      .to(".l2 span", { yPercent: -115, duration: at(0.035), ease: "power3.in" }, at(0.66))
      .fromTo(".glint", { scale: 0, rotation: -40, autoAlpha: 0 }, { scale: 1, rotation: 20, autoAlpha: 1, duration: at(0.035), ease: "power2.out" }, at(0.64))
      .to(".glint", { scale: 2.6, rotation: 70, duration: at(0.04), ease: "power3.in" }, at(0.675));

    // 3: one white frame, and the world is ink
    tl.fromTo(".draw .flash", { autoAlpha: 0 }, { autoAlpha: 1, duration: at(0.025), ease: "power2.in" }, at(0.69))
      .set(".insert", { autoAlpha: 0 }, at(0.718))
      .set(".ink", { autoAlpha: 1 }, at(0.718))
      .to(".draw .flash", { autoAlpha: 0, duration: at(0.06), ease: "power2.out" }, at(0.72))
      .fromTo(".ink .ink-frame", { scale: 1.16 }, { scale: 1, duration: at(0.2), ease: "power3.out" }, at(0.718))
      .fromTo(sweep, { a: 168 }, { a: 430, duration: at(0.14), ease: "power2.inOut", onUpdate: wedge }, at(0.74))
      .set(".cut-line", { autoAlpha: 1 }, at(0.9))
      .fromTo(".cut-line", { scaleX: 0 }, { scaleX: 1, duration: at(0.055), ease: "power3.in" }, at(0.9))
      .to(".ink .ink-frame", { x: -9, y: 5, duration: at(0.008), yoyo: true, repeat: 3 }, at(0.955));

    // 4: the page parts along the cut
    const T = U - S;
    tl.set([".ink", ".bar", ".cut-line"], { autoAlpha: 0 }, S)
      .set(".halves", { autoAlpha: 1 }, S)
      .set(stage, { pointerEvents: "none" }, S)
      .fromTo(".half-a", { x: 0, y: 0, rotation: 0 }, { x: -8, y: -22, duration: T * 0.1, ease: "power4.out" }, S)
      .fromTo(".half-b", { x: 0, y: 0, rotation: 0 }, { x: 8, y: 22, duration: T * 0.1, ease: "power4.out" }, S)
      .to(".half-a", { x: () => -innerWidth * 0.07, y: () => -innerHeight * 1.12, rotation: -7, duration: T * 0.9, ease: "power1.in" }, S + T * 0.1)
      .to(".half-b", { x: () => innerWidth * 0.07, y: () => innerHeight * 1.12, rotation: 5, duration: T * 0.9, ease: "power1.in" }, S + T * 0.1)
      .set(stage, { autoAlpha: 0 }, U - 0.01)
      .set({}, {}, U);
  }, section);

  ScrollTrigger.refresh();
  return () => {
    cancelWarm();
    ctx.revert();
    stopPetals();
    removeEventListener("resize", measureCut);
    for (const s of $$(".ink-stroke", stage)) s.style.clipPath = "";
  };
}
