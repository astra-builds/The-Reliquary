/**
 * Act V: the covenant. The vault burns into vellum, the claimed relics are
 * written into a ledger, and the visitor presses a seal to swear them.
 */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { $, $$, isStill, whenIdle } from "../core/env";
import { play } from "../core/audio";
import { priceOf, satchel } from "../core/satchel";
import { enchantById, marks, relicById } from "../data/relics";
import { createBurn, type Burn } from "../fx/burn";

const PAPER = [227, 206, 169] as const;

export function initCovenant(): () => void {
  const section = $("#covenant");
  const ledger = $("[data-ledger]", section);
  const empty = $("[data-empty]", section);
  const totalRow = $("[data-ledger-total]", section);
  const seal = $<HTMLButtonElement>("[data-seal]", section);
  const hanko = $(".hanko", section);
  const message = $("[data-sealed]", section);
  const abort = new AbortController();
  const { signal } = abort;
  let sealed = false;

  const unsubscribe = satchel.subscribe(() => {
    const items = satchel.items;
    ledger.replaceChildren(
      ...items.map((claim) => {
        const relic = relicById(claim.relic);
        const li = document.createElement("li");
        li.innerHTML = `
          <img src="/art/thumb-${relic.id}.webp" alt="" width="56" height="56">
          <span class="ledger-name"><b></b><i></i></span>
          <span class="ledger-price"></span>
          <button type="button" class="ledger-remove" data-release="${relic.id}">Strike out</button>`;
        $("b", li).textContent = relic.name;
        $("i", li).textContent = claim.enchant === "bare" ? "bare steel" : `bound with ${enchantById(claim.enchant).name}`;
        $(".ledger-price", li).textContent = marks(priceOf(claim));
        $("button", li).setAttribute("aria-label", `Strike out ${relic.name}`);
        return li;
      }),
    );
    empty.hidden = items.length > 0;
    totalRow.hidden = items.length === 0;
    $("[data-total]", totalRow).textContent = marks(satchel.total);
    seal.disabled = items.length === 0;
    if (sealed) {
      sealed = false;
      gsap.set(hanko, { autoAlpha: 0 });
      message.textContent = "";
    }
  });

  // ---- the seal: hold to press it home
  const fill = { v: 0 };
  const setFill = () => seal.style.setProperty("--charge", String(fill.v));
  const stampIt = () => {
    if (sealed) return;
    sealed = true;
    play("stamp");
    const mark = Array.from({ length: 4 }, () => "ABCDEFGHJKMNPRSTVWXZ23456789"[(Math.random() * 28) | 0]).join("");
    message.textContent = `Sworn. The Reliquary holds these until the new moon. Your bearer mark is R-${mark}.`;
    const tl = gsap.timeline();
    tl.fromTo(hanko, { autoAlpha: 0, scale: 2.4, rotation: -24 }, { autoAlpha: 1, scale: 1, rotation: -8, duration: 0.28, ease: "power4.in" });
    if (!isStill()) {
      tl.to(".ledger-sheet", { y: 7, duration: 0.05, yoyo: true, repeat: 3 })
        .fromTo($$(".splat", section), { scale: 0, autoAlpha: 1 }, { scale: 1, duration: 0.3, ease: "power3.out", stagger: 0.015 }, 0.28);
    }
    tl.fromTo(message, { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.5 }, 0.4);
  };
  let press: gsap.core.Tween | null = null;
  const begin = () => {
    if (sealed || seal.disabled) return;
    press?.kill();
    press = gsap.to(fill, { v: 1, duration: 1.1 * (1 - fill.v), ease: "none", onUpdate: setFill, onComplete: stampIt });
  };
  const cancel = () => {
    press?.kill();
    press = gsap.to(fill, { v: 0, duration: 0.35, onUpdate: setFill });
  };
  seal.addEventListener("pointerdown", begin, { signal });
  seal.addEventListener("pointerup", cancel, { signal });
  seal.addEventListener("pointerleave", cancel, { signal });
  seal.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
  // keyboard users seal with a single activation
  seal.addEventListener("click", (e) => {
    if (e.detail === 0) stampIt();
  }, { signal });
  ledger.addEventListener("click", (e) => {
    const id = (e.target as Element).closest<HTMLElement>("[data-release]")?.dataset.release;
    if (id) satchel.release(id as Parameters<typeof satchel.release>[0]);
  }, { signal });

  // ---- the burn
  let burn: Burn | null = null;
  let trigger: ScrollTrigger | null = null;
  let cancelWarm = () => {};
  if (!isStill()) {
    let last = 0;
    const state = { p: 0 };
    const apply = (p: number) => {
      if (last < 0.05 && p >= 0.05) play("swell");
      last = p;
      burn?.set(p);
      section.style.visibility = p >= 0.999 ? "" : "hidden";
    };
    const tween = gsap.fromTo(state, { p: 0 }, {
      p: 1,
      ease: "none",
      onUpdate: () => apply(state.p),
      scrollTrigger: { trigger: section, start: "top bottom", end: "top top", scrub: 0.4 },
    });
    trigger = tween.scrollTrigger!;
    apply(trigger.progress);
    cancelWarm = whenIdle(() => {
      burn = createBurn(PAPER);
      apply(state.p);
    });
  }

  return () => {
    abort.abort();
    unsubscribe();
    press?.kill();
    trigger?.animation?.kill();
    trigger?.kill();
    cancelWarm();
    burn?.dispose();
    section.style.visibility = "";
  };
}
