/** Header tools, claim buttons and the satchel drawer. Bound once for the page. */
import gsap from "gsap";
import { $, $$, isStill } from "../core/env";
import { play, setSound, soundOn } from "../core/audio";
import { priceOf, satchel } from "../core/satchel";
import { enchantById, marks, relicById, type RelicId } from "../data/relics";

/** A mote carries the claimed relic from the button to the satchel. */
function carry(from: Element): void {
  const count = $("[data-count]");
  const bump = () => gsap.fromTo(count, { scale: 2.1, color: "#fff3cf" }, { scale: 1, color: "", duration: 0.6, ease: "elastic.out(1, 0.4)" });
  play("chime");
  if (isStill()) return;
  const a = from.getBoundingClientRect();
  const b = count.getBoundingClientRect();
  for (let i = 0; i < 9; i++) {
    const mote = document.createElement("i");
    mote.className = "mote";
    document.body.append(mote);
    const sx = a.left + a.width * Math.random();
    const sy = a.top + a.height / 2;
    gsap.set(mote, { x: sx, y: sy, scale: 0.4 + Math.random() });
    gsap.to(mote, { x: b.left + b.width / 2, duration: 0.75, delay: i * 0.035, ease: "power1.inOut" });
    gsap.to(mote, {
      y: b.top + b.height / 2,
      duration: 0.75,
      delay: i * 0.035,
      ease: "back.in(1.8)",
      onComplete: () => {
        mote.remove();
        if (i === 8) bump();
      },
    });
  }
}

export function initHud(options: { toggleStill(): void; jump(chapter: string): void }): void {
  const dialog = $<HTMLDialogElement>("[data-satchel]");
  const list = $("[data-satchel-list]", dialog);
  const count = $("[data-count]");
  const sound = $<HTMLButtonElement>("[data-sound]");
  const still = $<HTMLButtonElement>("[data-still]");

  sound.addEventListener("click", () => {
    setSound(!soundOn());
    sound.setAttribute("aria-pressed", String(soundOn()));
    $("span", sound).textContent = soundOn() ? "Sound on" : "Sound off";
  });

  still.setAttribute("aria-pressed", String(isStill()));
  still.addEventListener("click", () => {
    options.toggleStill();
    still.setAttribute("aria-pressed", String(isStill()));
  });

  $("[data-satchel-open]").addEventListener("click", () => dialog.showModal());
  dialog.addEventListener("click", (e) => {
    const target = e.target as Element;
    const release = target.closest<HTMLElement>("[data-release]")?.dataset.release;
    if (release) satchel.release(release as RelicId);
    if (target === dialog || target.closest("[data-close]")) dialog.close();
  });

  document.addEventListener("click", (e) => {
    const target = e.target as Element;
    const jump = target.closest<HTMLElement>("[data-jump]");
    if (jump) {
      e.preventDefault();
      dialog.close();
      options.jump(jump.dataset.jump!);
    }
    const claim = target.closest<HTMLButtonElement>("[data-claim]");
    if (claim) {
      const id = claim.dataset.claim as RelicId;
      if (satchel.has(id)) dialog.showModal();
      else {
        satchel.claim(id, "bare");
        carry(claim);
      }
    }
  });
  document.addEventListener("claimed", (e) => carry(e.target as Element));

  satchel.subscribe(() => {
    const items = satchel.items;
    count.textContent = String(items.length);
    for (const button of $$<HTMLButtonElement>("[data-claim]")) {
      const id = button.dataset.claim as RelicId;
      const held = Boolean(satchel.has(id));
      button.textContent = held ? "In your satchel" : `Claim for ${marks(relicById(id).price)}`;
      button.classList.toggle("held", held);
    }
    list.replaceChildren(
      ...items.map((c) => {
        const relic = relicById(c.relic);
        const li = document.createElement("li");
        li.innerHTML = `<img src="/art/thumb-${relic.id}.webp" alt="" width="64" height="64">
          <span><b></b><i></i></span><button type="button" data-release="${relic.id}">Remove</button>`;
        $("b", li).textContent = relic.name;
        $("i", li).textContent = `${enchantById(c.enchant).name}, ${marks(priceOf(c))}`;
        return li;
      }),
    );
    $("[data-satchel-empty]", dialog).hidden = items.length > 0;
    $("[data-satchel-foot]", dialog).hidden = items.length === 0;
    $("[data-satchel-total]", dialog).textContent = marks(satchel.total);
  });
}
