/**
 * Act III: the Storm-Caller. Lightning tears a rift through Act II, the spear
 * descends, the visitor can call strikes down onto it, and finally the whole
 * storm breaks like glass to reveal the vault.
 */
import gsap from "gsap";
import { $, isLite, isStill, overlapUnits, stuckUnits, whenIdle } from "../core/env";
import { play } from "../core/audio";
import { getFx } from "../fx/gl";
import { createShatter, type Shatter } from "../fx/shatter";
import { initBolts, initRain, jagged } from "../fx/weather";

export function initStorm(): () => void {
  const section = $("#storm");
  const stage = $(".stage", section);
  const world = $(".storm-world", stage);
  const bg = $<HTMLImageElement>(".storm-bg img", stage);
  const spear = $<HTMLImageElement>(".spear", stage);
  const flash = $(".storm-flash", stage);
  const call = $<HTMLButtonElement>("[data-call]", stage);
  const edges = Array.from(stage.querySelectorAll<SVGPolylineElement>(".rift-edges polyline"));
  const bolts = initBolts($<HTMLCanvasElement>(".bolts", stage));
  let riftP = isStill() ? 1 : 0;
  let shatterP = 0;
  const stormLive = () => riftP > 0.02 && shatterP < 0.02;
  const stopRain = initRain($<HTMLCanvasElement>(".rain", stage), isLite() ? 90 : 190, () => stormLive() && !isStill());

  const spearTip = (): [number, number] => {
    const r = spear.getBoundingClientRect();
    const s = stage.getBoundingClientRect();
    return [r.left - s.left + r.width / 2, r.top - s.top + r.height * 0.04];
  };

  const lightUp = (peak: number) =>
    gsap.fromTo(flash, { opacity: peak }, { opacity: 0, duration: 0.65, ease: "power3.out", overwrite: true });

  // ---- calling the storm
  let charge = 0;
  let charging = false;
  let calls = 0;
  const setCharge = (v: number) => call.style.setProperty("--charge", String(v));
  const strike = () => {
    const [x, y] = spearTip();
    bolts.strike([x + (Math.random() - 0.5) * stage.clientWidth * 0.5, -30], [x, y], 0.7 + charge * 0.7);
    if (charge > 0.75) bolts.strike([x + (Math.random() - 0.5) * stage.clientWidth, -30], [x, y + 40], 0.8);
    lightUp(0.3 + charge * 0.35);
    play("thunder");
    if (!isStill()) {
      gsap.fromTo(world, { x: -7 - charge * 9, y: 4 }, { x: 0, y: 0, duration: 0.5, ease: "elastic.out(1.4, 0.18)" });
      gsap.fromTo(spear, { scale: 1.06 }, { scale: 1, duration: 0.7, ease: "power2.out" });
    }
    calls++;
    $(".call-label", call).textContent = calls > 2 ? "It will not stop now" : "Call again";
  };
  const chargeTick = (_t: number, delta: number) => {
    charge = Math.min(1, charge + delta / 900);
    setCharge(charge);
  };
  const begin = () => {
    if (charging) return;
    charging = true;
    charge = 0;
    gsap.ticker.add(chargeTick);
  };
  const loose = () => {
    if (!charging) return;
    charging = false;
    gsap.ticker.remove(chargeTick);
    strike();
    charge = 0;
    setCharge(0);
  };
  const abort = new AbortController();
  const { signal } = abort;
  call.addEventListener("pointerdown", begin, { signal });
  call.addEventListener("pointerup", loose, { signal });
  call.addEventListener("pointerleave", loose, { signal });
  call.addEventListener("click", (e) => {
    if (e.detail === 0) strike(); // keyboard activation
  }, { signal });

  // distant lightning now and then, never faster than one every few seconds
  let ambient: gsap.core.Tween | null = null;
  const rumble = () => {
    if (stormLive() && !isStill() && !document.hidden) {
      const x = stage.clientWidth * (0.08 + Math.random() * 0.84);
      bolts.strike([x, -20], [x + (Math.random() - 0.5) * 220, stage.clientHeight * (0.3 + Math.random() * 0.2)], 0.38);
      lightUp(0.12);
    }
    ambient = gsap.delayedCall(4 + Math.random() * 4, rumble);
  };
  ambient = gsap.delayedCall(3, rumble);

  const dispose = () => {
    abort.abort();
    ambient?.kill();
    gsap.ticker.remove(chargeTick);
    stopRain();
    bolts.dispose();
  };

  if (isStill()) return dispose;

  // ---- the rift
  let spine: [number, number][] = [];
  const buildSpine = () => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    spine = jagged([w * 0.5, -30], [w * 0.5, h + 30], w * 0.17, 4);
  };
  buildSpine();

  const setRift = (p: number) => {
    const crossed = riftP < 0.015 && p >= 0.015;
    riftP = p;
    const w = stage.clientWidth;
    const half = Math.pow(p, 2.1) * w * 0.66;
    const rough = 1 - p * 0.75;
    const left: string[] = [];
    const right: string[] = [];
    spine.forEach(([x, y], i) => {
      const bite = (i % 2 ? 1 : -1) * 26 * rough * Math.min(1, p * 6);
      left.push(`${(x - half - bite).toFixed(1)},${y.toFixed(1)}`);
      right.push(`${(x + half + bite * 0.6).toFixed(1)},${y.toFixed(1)}`);
    });
    if (p >= 0.999) world.style.clipPath = "none";
    else if (p <= 0.001) world.style.clipPath = "polygon(0 0, 0 0, 0 0)";
    else {
      const poly = [...left, ...[...right].reverse()].map((s) => s.replace(",", "px ") + "px");
      world.style.clipPath = `polygon(${poly.join(",")})`;
    }
    edges.forEach((edge, i) => edge.setAttribute("points", (i % 2 ? right : left).join(" ")));
    $(".rift-edges", stage).style.opacity = p > 0.001 && p < 0.98 ? String(Math.min(1, (1 - p) * 2.4)) : "0";
    if (crossed) {
      bolts.strike([w * 0.5 + (Math.random() - 0.5) * 120, -40], [w * 0.5, stage.clientHeight * 0.1], 1.5);
      lightUp(0.55);
      play("thunder");
    }
  };
  setRift(0);

  // ---- the shatter
  let shatter: Shatter | null = null;
  let loading: Promise<void> | null = null;
  let loaded = false; // textures are on the GPU
  let placed = false; // shards match the current layout
  let dead = false;

  /** Compile the shader and upload both images while nothing is moving. */
  const warm = (): void => {
    if (loading || dead) return;
    shatter = createShatter();
    if (!shatter) return;
    bg.loading = "eager";
    loading = Promise.all([bg.decode(), spear.decode()])
      .then(() => Promise.all([bg, spear].map((img) => createImageBitmap(img, { premultiplyAlpha: "premultiply" }))))
      .then(([backdrop, weapon]) => {
        if (!dead) {
          shatter!.textures(backdrop!, weapon!);
          loaded = true;
          if (shatterP > 0.001) setShatter(shatterP);
        }
        backdrop!.close();
        weapon!.close();
      })
      .catch(() => {
        loading = null; // try again on the next approach
      });
  };
  const cancelWarm = whenIdle(warm, 2500);

  /** Read where the DOM has the backdrop and spear, so the glass copy lines up. */
  const place = () => {
    const origin = stage.getBoundingClientRect();
    const b = bg.getBoundingClientRect();
    const k = Math.max(b.width / bg.naturalWidth, b.height / bg.naturalHeight); // object-fit: cover
    const bw = bg.naturalWidth * k;
    const bh = bg.naturalHeight * k;
    const s = spear.getBoundingClientRect();
    const sx = s.left - origin.left;
    const sy = s.top - origin.top;
    shatter!.layout(
      [stage.clientWidth, stage.clientHeight],
      [b.left - origin.left + (b.width - bw) / 2, b.top - origin.top + (b.height - bh) / 2, bw, bh],
      [sx, sy, s.width, s.height],
      [sx + s.width / 2, Math.max(stage.clientHeight * 0.2, sy + s.height * 0.22)],
    );
    placed = true;
  };

  const setShatter = (p: number) => {
    if (p > 0.001) warm();
    if (p > 0.001 && loaded && !placed) place();
    if (p <= 0.001) placed = false; // re-read the layout next time it breaks
    if (shatterP < 0.03 && p >= 0.03) play("shatter");
    shatterP = p;
    const broken = p > 0.001;
    if (shatter) {
      shatter.set(p);
      // the DOM scene stays up until its glass copy is ready to replace it
      world.style.visibility = broken && loaded ? "hidden" : "";
    } else if (!getFx()) {
      world.style.opacity = String(1 - p); // no WebGL: a plain dissolve
      world.style.visibility = p > 0.99 ? "hidden" : "";
    }
    stage.classList.toggle("broken", broken);
    if (broken) bolts.clear();
  };

  const onResize = () => {
    placed = false;
    buildSpine();
    setRift(riftP);
  };
  window.addEventListener("resize", onResize, { signal });

  const ctx = gsap.context(() => {
    const U = stuckUnits(section);
    const T2 = overlapUnits(section);
    const T3 = overlapUnits($("#vault"));
    const end = U - T3;
    const rift = { p: 0 };
    const crack = { p: 0 };

    const tl = gsap.timeline({
      defaults: { ease: "none" },
      scrollTrigger: { trigger: section, start: "top top", end: "bottom bottom", scrub: 0.45 },
    });
    tl.fromTo(rift, { p: 0 }, { p: 1, duration: T2, onUpdate: () => setRift(rift.p) }, 0)
      .fromTo(".storm-bg", { scale: 1.3 }, { scale: 1.04, duration: end, ease: "power2.out" }, 0)
      .fromTo(spear, { yPercent: -92, rotation: 9 }, { yPercent: 0, rotation: 0, duration: T2 * 0.9, ease: "power3.out" }, T2 * 0.55)
      .fromTo(".storm-copy h2", { yPercent: 105 }, { yPercent: 0, duration: 36, ease: "power3.out" }, T2 * 0.85)
      .fromTo(".storm-copy .epithet, .storm-copy .lore, .storm-actions", { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 36, stagger: 14 }, T2 * 0.95)
      .to(".storm-copy", { autoAlpha: 0, x: -50, duration: 24, ease: "power2.in" }, end - 26)
      .fromTo(crack, { p: 0 }, { p: 1, duration: T3, onUpdate: () => setShatter(crack.p) }, end)
      .set({}, {}, U);
  }, section);

  return () => {
    ctx.revert();
    dead = true;
    cancelWarm();
    dispose();
    shatter?.dispose();
    world.style.cssText = "";
    stage.classList.remove("broken");
  };
}
