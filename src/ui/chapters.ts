/**
 * Navigation through the story. Jumps cut through black instead of replaying
 * every transition at speed, and the rail shows where you are.
 */
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { $, $$, isStill, overlapUnits, stuckUnits } from "../core/env";

export const CHAPTERS = ["draw", "blade", "storm", "vault", "covenant"] as const;
export type Chapter = (typeof CHAPTERS)[number];

/** Scroll position at which a chapter is composed and readable. */
export function chapterY(chapter: Chapter): number {
  const el = $(`#${chapter}`);
  const top = el.getBoundingClientRect().top + scrollY;
  if (isStill() || chapter === "draw" || chapter === "covenant") return chapter === "draw" ? 0 : top;
  const stageH = $(".stage", el).offsetHeight;
  const px = (units: number) => (units / 100) * stageH;
  if (chapter === "blade") {
    const next = $("#storm");
    return top + px(stuckUnits(el) - overlapUnits(next) - 62);
  }
  if (chapter === "storm") return top + px(overlapUnits(el) * 1.9);
  return top + px(overlapUnits(el) * 1.08);
}

export function jumpTo(chapter: Chapter): void {
  const veil = $(".veil");
  const go = () => {
    window.scrollTo({ top: chapterY(chapter), behavior: "instant" });
    ScrollTrigger.update();
    for (const st of ScrollTrigger.getAll()) st.getTween()?.progress(1);
    history.replaceState(null, "", chapter === "draw" ? location.pathname : `#${chapter}`);
  };
  if (isStill()) return go();
  gsap
    .timeline()
    .to(veil, { autoAlpha: 1, duration: 0.22, ease: "power2.in" })
    .add(go)
    .to(veil, { autoAlpha: 0, duration: 0.6, ease: "power2.out" }, "+=0.12");
}

export function initChapters(): () => void {
  const buttons = $$<HTMLButtonElement>(".rail button");
  const fill = $(".rail-fill");
  let active: Chapter | null = null;

  const update = () => {
    const probe = scrollY + innerHeight * 0.5;
    let found: Chapter = "draw";
    for (const c of CHAPTERS) if (probe >= chapterY(c) - innerHeight * 0.4) found = c;
    const max = document.documentElement.scrollHeight - innerHeight;
    fill.style.transform = `scaleY(${max > 0 ? scrollY / max : 0})`;
    const onPaper = $("#covenant").getBoundingClientRect().top < 40;
    document.documentElement.classList.toggle("on-paper", onPaper);
    if (found === active) return;
    active = found;
    buttons.forEach((b) => {
      if (b.dataset.jump === found) b.setAttribute("aria-current", "step");
      else b.removeAttribute("aria-current");
    });
  };

  const st = ScrollTrigger.create({ start: 0, end: "max", onUpdate: update, onRefresh: update });
  update();
  return () => st.kill();
}
