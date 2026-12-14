import "@fontsource-variable/grenze-gotisch/wght.css";
import "@fontsource/spectral/latin-300.css";
import "@fontsource/spectral/latin-400.css";
import "@fontsource/spectral/latin-400-italic.css";
import "@fontsource/spectral/latin-600.css";
import "./styles/base.css";
import "./styles/hud.css";
import "./styles/gate.css";
import "./styles/draw.css";
import "./styles/realms.css";
import "./styles/vault.css";
import "./styles/covenant.css";
import "./styles/still.css";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

import { $, isStill, setStill } from "./core/env";
import { initGate } from "./acts/gate";
import { initDraw, playIntro } from "./acts/draw";
import { initBlade } from "./acts/blade";
import { initStorm } from "./acts/storm";
import { initVault } from "./acts/vault";
import { initCovenant } from "./acts/covenant";
import { CHAPTERS, chapterY, initChapters, jumpTo, type Chapter } from "./ui/chapters";
import { initHud } from "./ui/hud";

gsap.registerPlugin(ScrollTrigger, SplitText);
ScrollTrigger.config({ ignoreMobileResize: true });
history.scrollRestoration = "manual";

declare global {
  interface Window {
    __reliquary?: boolean;
  }
}
window.__reliquary = true;

const approaching = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      approaching.unobserve(entry.target);
      for (const img of entry.target.querySelectorAll("img")) {
        img.loading = "eager";
        void img.decode().catch(() => {});
      }
    }
  },
  { rootMargin: "120% 0px" },
);
document.querySelectorAll("main > section").forEach((section) => approaching.observe(section));

let teardown: (() => void)[] = [];
/** Acts are (re)mounted in page order so scroll positions resolve correctly. */
function mount(): void {
  teardown = [initDraw(), initBlade(), initStorm(), initVault(), initCovenant(), initChapters()];
  ScrollTrigger.refresh();
}
function unmount(): void {
  teardown.reverse().forEach((fn) => fn());
  teardown = [];
}

const currentChapter = (): Chapter =>
  (document.querySelector<HTMLElement>(".rail [aria-current]")?.dataset.jump as Chapter) ?? "draw";

function remount(): void {
  const chapter = currentChapter();
  unmount();
  mount();
  window.scrollTo({ top: chapterY(chapter), behavior: "instant" });
  ScrollTrigger.update();
}

initHud({
  toggleStill() {
    const chapter = currentChapter();
    unmount();
    setStill(!isStill());
    mount();
    window.scrollTo({ top: chapterY(chapter), behavior: "instant" });
    ScrollTrigger.update();
  },
  jump: (chapter) => jumpTo(chapter as Chapter),
});

mount();
const gate = initGate(playIntro);
if (!document.documentElement.classList.contains("gated")) playIntro();

$("[data-close-gate]").addEventListener("click", () => {
  if (isStill()) return jumpTo("draw");
  gate.close();
});

// Deep links land on a composed chapter rather than mid-transition.
const hash = location.hash.slice(1) as Chapter;
if (CHAPTERS.includes(hash)) {
  requestAnimationFrame(() => {
    window.scrollTo({ top: chapterY(hash), behavior: "instant" });
    ScrollTrigger.update();
    for (const st of ScrollTrigger.getAll()) st.getTween()?.progress(1);
  });
} else {
  window.scrollTo(0, 0);
}

addEventListener("hashchange", () => {
  const id = location.hash.slice(1) as Chapter;
  if (CHAPTERS.includes(id)) jumpTo(id);
});

// Keyboard focus moving into a chapter that is not on screen brings it forward.
document.querySelector("main")!.addEventListener("focusin", (e) => {
  const target = e.target as HTMLElement;
  if (isStill() || !target.matches(":focus-visible")) return;
  const id = target.closest("section")?.id as Chapter | undefined;
  if (id && CHAPTERS.includes(id) && id !== currentChapter()) jumpTo(id);
});

// Layout-dependent scenes are rebuilt when the breakpoint or width changes.
let width = innerWidth;
let height = innerHeight;
let timer = 0;
addEventListener("resize", () => {
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    // ignore mobile browser chrome sliding in and out
    if (innerWidth === width && Math.abs(innerHeight - height) < 140) return;
    width = innerWidth;
    height = innerHeight;
    remount();
  }, 220);
});

void document.fonts.ready.then(() => ScrollTrigger.refresh());

if (import.meta.hot) import.meta.hot.dispose(unmount);
