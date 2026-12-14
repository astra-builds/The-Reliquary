/**
 * Act IV: the vault. Six relics on one dais. Choosing another takes the current
 * one apart into motes that re-form as the next; enchantments change what those
 * motes do; reaching into a relic disturbs it.
 */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { $, $$, isLite, isStill, overlapUnits, whenIdle } from "../core/env";
import { play } from "../core/audio";
import { satchel } from "../core/satchel";
import { ENCHANTMENTS, RELICS, marks, type EnchantId, type Relic } from "../data/relics";
import { createMorph, sampleCloud, type Cloud, type Morph } from "../fx/morph";

export function initVault(): () => void {
  const section = $("#vault");
  const stage = $(".stage", section);
  const plinth = $(".plinth", stage);
  const image = $<HTMLImageElement>(".relic-img", plinth);
  const floater = $(".relic-float", plinth);
  const card = $(".relic-card", stage);
  const tabs = $$<HTMLButtonElement>("[role=tab]", stage);
  const radios = $$<HTMLInputElement>("input[name=enchant]", stage);
  const buy = $<HTMLButtonElement>("[data-claim-vault]", stage);
  const abort = new AbortController();
  const { signal } = abort;

  let index = Math.max(0, tabs.findIndex((t) => t.getAttribute("aria-selected") === "true"));
  let enchant: EnchantId = radios.find((r) => r.checked)?.value as EnchantId;
  let morph: Morph | null = null;
  let current = false; // is the vault the scene on screen?
  let formed = false;
  let timeline: gsap.core.Timeline | null = null;

  const relic = (): Relic => RELICS[index]!;
  const sources = RELICS.map((r) => {
    const img = new Image();
    img.decoding = "async";
    img.dataset.src = `/art/${r.id}.webp`;
    return img;
  });
  const ready = (i: number): Promise<HTMLImageElement> => {
    const img = sources[i]!;
    if (!img.src) img.src = img.dataset.src!;
    return img.decode().then(() => img);
  };

  /** Contain-fit of a tilted image inside the dais box. */
  const fitSize = (img: HTMLImageElement, tilt: number) => {
    const rad = (Math.abs(tilt) * Math.PI) / 180;
    const rw = img.naturalWidth * Math.cos(rad) + img.naturalHeight * Math.sin(rad);
    const rh = img.naturalWidth * Math.sin(rad) + img.naturalHeight * Math.cos(rad);
    const k = Math.min(plinth.clientWidth / rw, plinth.clientHeight / rh);
    return { w: img.naturalWidth * k, h: img.naturalHeight * k };
  };

  const cloudFor = (img: HTMLImageElement, tilt: number): Cloud =>
    sampleCloud(img, { w: plinth.clientWidth, h: plinth.clientHeight }, fitSize(img, tilt), tilt, morph!.count);

  const place = (img: HTMLImageElement, r: Relic) => {
    const { w, h } = fitSize(img, r.tilt);
    image.src = img.src;
    image.alt = r.alt;
    image.style.width = `${w}px`;
    image.style.height = `${h}px`;
    image.style.rotate = `${r.tilt}deg`;
  };

  const describe = () => {
    const r = relic();
    const e = ENCHANTMENTS.find((x) => x.id === enchant)!;
    $("[data-name]", card).textContent = r.name;
    $("[data-epithet]", card).textContent = r.epithet;
    $("[data-lore]", card).textContent = r.lore;
    $("[data-facts]", card).replaceChildren(
      ...r.facts.map(([k, v]) => {
        const row = document.createElement("div");
        const dt = document.createElement("dt");
        const dd = document.createElement("dd");
        dt.textContent = k;
        dd.textContent = v;
        row.append(dt, dd);
        return row;
      }),
    );
    $("[data-effect]", stage).textContent = e.effect;
    const held = satchel.has(r.id);
    const same = held?.enchant === enchant;
    buy.textContent = same ? "In your satchel" : held ? `Re-enchant for ${marks(r.price + e.price)}` : `Claim for ${marks(r.price + e.price)}`;
    buy.classList.toggle("held", Boolean(same));
  };

  const applyEnchant = () => {
    const i = ENCHANTMENTS.findIndex((e) => e.id === enchant);
    const e = ENCHANTMENTS[i]!;
    stage.style.setProperty("--tint", `rgb(${e.tint.map((c) => Math.round(c * 255)).join(" ")})`);
    stage.classList.toggle("enchanted", i > 0);
    if (!morph) return;
    morph.setEnchant(i, e.tint);
    gsap.to(morph.state, { aura: i > 0 ? 1 : 0, duration: 0.8 });
  };

  const select = async (next: number, focus = false) => {
    next = (next + RELICS.length) % RELICS.length;
    tabs.forEach((t, i) => {
      t.setAttribute("aria-selected", String(i === next));
      t.tabIndex = i === next ? 0 : -1;
    });
    if (focus) tabs[next]!.focus();
    if (next === index && formed) return;
    index = next;
    const r = relic();
    const img = await ready(index);
    if (next !== index) return; // superseded while loading
    describe();
    play("swell");
    gsap.fromTo(card.children, { autoAlpha: 0, x: -18 }, { autoAlpha: 1, x: 0, duration: 0.5, stagger: 0.06, overwrite: true });

    timeline?.kill();
    if (!morph || isStill()) {
      timeline = gsap
        .timeline()
        .to(floater, { opacity: 0, duration: 0.18 })
        .add(() => place(img, r))
        .to(floater, { opacity: 1, duration: 0.35 });
      return;
    }
    const cloud = cloudFor(img, r.tilt);
    morph.to(cloud);
    morph.state.mix = 0;
    timeline = gsap
      .timeline()
      .to(morph.state, { alpha: 1, duration: 0.16 }, 0)
      .to(floater, { opacity: 0, duration: 0.22 }, 0.04)
      .to(morph.state, { mix: 1, duration: 1.45, ease: "none" }, 0.08)
      .add(() => place(img, r), 0.5)
      .to(floater, { opacity: 1, duration: 0.5, ease: "power2.in" }, 1.16)
      .to(morph.state, { alpha: 0, duration: 0.45 }, 1.34);
    formed = true;
  };

  /** First arrival: the relic condenses out of a ring of dust. */
  const materialize = async () => {
    const img = await ready(index);
    const r = relic();
    place(img, r);
    if (!morph || !current) return;
    const cloud = cloudFor(img, r.tilt);
    const dust: Cloud = { pos: new Float32Array(morph.count * 2), color: new Uint8Array(cloud.color) };
    for (let i = 0; i < morph.count; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = 0.5 + Math.random() * 0.55;
      dust.pos[i * 2] = 0.5 + Math.cos(a) * d * 1.2;
      dust.pos[i * 2 + 1] = 0.5 + Math.sin(a) * d * 0.7;
      dust.color[i * 4 + 3] = 0;
    }
    morph.show(dust);
    morph.to(cloud);
    formed = true;
    timeline?.kill();
    timeline = gsap
      .timeline()
      .set(floater, { opacity: 0 })
      .set(morph.state, { alpha: 1 })
      .to(morph.state, { mix: 1, duration: 1.7, ease: "none" })
      .to(floater, { opacity: 1, duration: 0.55, ease: "power2.in" }, 1.25)
      .to(morph.state, { alpha: 0, duration: 0.5 }, 1.45);
  };

  // ---- controls
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => void select(i), { signal });
    tab.addEventListener(
      "keydown",
      (e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step && e.key !== "Home" && e.key !== "End") return;
        e.preventDefault();
        void select(e.key === "Home" ? 0 : e.key === "End" ? RELICS.length - 1 : index + step, true);
      },
      { signal },
    );
  });
  radios.forEach((radio) =>
    radio.addEventListener(
      "change",
      () => {
        enchant = radio.value as EnchantId;
        applyEnchant();
        describe();
        play(enchant === "tempest" ? "thunder" : "swell");
      },
      { signal },
    ),
  );
  buy.addEventListener(
    "click",
    () => {
      const held = satchel.has(relic().id);
      if (held?.enchant === enchant) {
        document.querySelector<HTMLButtonElement>("[data-satchel-open]")?.click();
        return;
      }
      satchel.claim(relic().id, enchant);
      buy.dispatchEvent(new CustomEvent("claimed", { bubbles: true }));
    },
    { signal },
  );
  const unsubscribe = satchel.subscribe(describe);

  // swipe the dais to browse on touch screens
  let startX: number | null = null;
  plinth.addEventListener("pointerdown", (e) => (startX = e.clientX), { signal });
  plinth.addEventListener(
    "pointerup",
    (e) => {
      if (startX !== null && Math.abs(e.clientX - startX) > 46) void select(index + (e.clientX < startX ? 1 : -1));
      startX = null;
    },
    { signal },
  );

  // reach into the relic and it loosens into motes
  let settle: gsap.core.Tween | null = null;
  plinth.addEventListener(
    "pointermove",
    (e) => {
      if (!morph || !current || isStill() || timeline?.isActive() || e.pointerType === "touch") return;
      morph.setPointer(e.clientX, e.clientY);
      gsap.to(morph.state, { alpha: 1, duration: 0.25, overwrite: "auto" });
      gsap.to(floater, { opacity: 0.22, duration: 0.25, overwrite: "auto" });
      settle?.kill();
      settle = gsap.delayedCall(0.7, () => {
        gsap.to(morph!.state, { alpha: 0, duration: 0.7, overwrite: "auto" });
        gsap.to(floater, { opacity: 1, duration: 0.6, overwrite: "auto" });
      });
    },
    { signal },
  );

  const layout = () => {
    const img = sources[index]!;
    if (!img.complete || !img.naturalWidth) return;
    place(img, relic());
    if (morph && formed) {
      morph.show(cloudFor(img, relic().tilt));
    }
  };
  window.addEventListener("resize", layout, { signal });

  // ---- lifecycle: particles are built in idle time, images when the vault is near
  const cancelWarm = isStill()
    ? () => {}
    : whenIdle(() => {
        morph = createMorph(isLite() ? 6000 : 15000);
        applyEnchant();
        morph?.setVisible(current);
        if (current && !formed) void materialize();
      });

  const near = new IntersectionObserver(
    ([entry]) => {
      if (!entry!.isIntersecting) return;
      near.disconnect();
      applyEnchant();
      sources.forEach((_, i) => void ready(i));
      void ready(index).then(() => {
        place(sources[index]!, relic());
        if (current) void materialize();
      });
    },
    { rootMargin: "150% 0px" },
  );
  near.observe(section);

  const tick = (_t: number, delta: number) => {
    if (!morph || !current) return;
    const r = plinth.getBoundingClientRect();
    morph.setRect(r.left, r.top, r.width, r.height);
    morph.tick(Math.min(delta / 1000, 0.05));
  };

  let trigger: ScrollTrigger | null = null;
  const setCurrent = (on: boolean) => {
    current = on;
    morph?.setVisible(on);
    if (on) {
      gsap.ticker.add(tick);
      if (morph && !formed) void materialize();
    } else {
      gsap.ticker.remove(tick);
    }
  };
  if (!isStill()) {
    trigger = ScrollTrigger.create({
      trigger: section,
      start: () => `top+=${(overlapUnits(section) / 100) * stage.clientHeight * 0.82} top`,
      end: "bottom 100%",
      onToggle: (self) => setCurrent(self.isActive),
    });
    setCurrent(trigger.isActive);
  }

  describe();
  return () => {
    abort.abort();
    cancelWarm();
    near.disconnect();
    unsubscribe();
    trigger?.kill();
    timeline?.kill();
    settle?.kill();
    gsap.ticker.remove(tick);
    morph?.dispose();
    morph = null;
    gsap.set(floater, { clearProps: "opacity" });
  };
}
