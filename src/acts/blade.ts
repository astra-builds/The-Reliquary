/**
 * Act II: the Moon-Splitter. The blade settles under a huge moon, light travels
 * its length as the legend is told, then it turns point-up to draw down the storm.
 */
import gsap from "gsap";
import { $, isCompact, isStill, overlapUnits, stuckUnits } from "../core/env";

export function initBlade(): () => void {
  const section = $("#blade");
  const stage = $(".stage", section);
  const sword = $(".sword", stage);
  const glint = $(".sweep i", stage);

  // Hovering the steel moves the light with your hand.
  const hover = gsap.quickTo(glint, "xPercent", { duration: 0.45, ease: "power3.out" });
  let hovering = 0;
  const move = (e: PointerEvent) => {
    const r = sword.getBoundingClientRect();
    hovering = performance.now();
    hover(((e.clientX - r.left) / r.width) * 455 - 55);
  };
  sword.addEventListener("pointermove", move, { passive: true });
  const unbind = () => sword.removeEventListener("pointermove", move);

  if (isStill()) return unbind;

  const ctx = gsap.context(() => {
    const U = stuckUnits(section);
    const T1 = overlapUnits(section); // revealed by the split
    const T2 = overlapUnits($("#storm")); // torn open by the storm
    const end = U - T2;
    const tilt = isCompact() ? -56 : -11;
    const shine = { x: -110 };
    const shineEnd = 460;

    // gravity: the tassel counter-turns against the sword, arriving a beat late with a small swing
    const tassel = $(".tassel", stage);
    gsap.set(tassel, { rotation: 26 - tilt });
    const swing = gsap.quickTo(tassel, "rotation", { duration: 1.1, ease: "elastic.out(1, 0.45)" });

    const tl = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: { trigger: section, start: "top top", end: "bottom bottom", scrub: 0.6 },
      onUpdate: () => swing(-Number(gsap.getProperty(sword, "rotation"))),
    });

    tl.fromTo(".sword", { rotation: tilt - 26, scale: 1.45, xPercent: 12 }, { rotation: tilt, scale: 1, xPercent: 0, duration: T1, ease: "power2.out" }, 0)
      .fromTo(".moon", { yPercent: 38, scale: 0.82 }, { yPercent: 0, scale: 1, duration: T1, ease: "power2.out" }, 0)
      .fromTo(".kanji", { clipPath: "inset(0% 0% 100% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: T1 * 0.7 }, T1 * 0.35)
      .fromTo(".blade-title h2", { yPercent: 105 }, { yPercent: 0, duration: T1 * 0.4, ease: "power3.out" }, T1 * 0.55)
      .fromTo(".blade-title .epithet", { autoAlpha: 0, x: -30 }, { autoAlpha: 1, x: 0, duration: T1 * 0.3, ease: "power2.out" }, T1 * 0.75);

    const story = end - 50 - T1 * 0.85;
    const from = T1 * 0.85;
    tl.fromTo(".blade-lore span", { yPercent: 105 }, { yPercent: 0, duration: story * 0.22, stagger: story * 0.22, ease: "power3.out" }, from)
      .fromTo(".blade-facts > div", { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: story * 0.2, stagger: story * 0.12 }, from + story * 0.2)
      .fromTo(".blade .claim", { clipPath: "inset(0% 100% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: story * 0.2 }, from + story * 0.62)
      .fromTo(shine, { x: -110 }, {
        x: shineEnd,
        duration: story,
        onUpdate: () => {
          if (performance.now() - hovering > 1200) gsap.set(glint, { xPercent: shine.x });
        },
      }, from)
      .fromTo(".sword", { rotation: tilt, scale: 1 }, { rotation: tilt + 3, scale: 1.05, duration: story, immediateRender: false }, from);

    // the blade stands up, point to the sky
    tl.to(".blade-copy", { autoAlpha: 0, y: -24, duration: 30, ease: "power2.in" }, end - 48)
      .to(".sword", {
        rotation: 90,
        scale: () => Math.min(1, (stage.clientHeight * 0.86) / sword.offsetWidth),
        y: () => stage.clientHeight * 0.54 - (sword.offsetTop + sword.offsetHeight / 2),
        duration: 48,
        ease: "power3.inOut",
      }, end - 48)
      .to(".kanji", { autoAlpha: 0, duration: 30 }, end - 48)
      .to(".moon", { scale: 1.25, autoAlpha: 0.4, duration: T2 + 20 }, end - 20)
      .set({}, {}, U);
  }, section);

  return () => {
    ctx.revert();
    unbind();
  };
}
