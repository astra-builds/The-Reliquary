export type RelicId = "katana" | "spear" | "helm" | "bow" | "shield" | "grimoire";
export type EnchantId = "bare" | "ember" | "rime" | "tempest" | "hollow";

export interface Relic {
  id: RelicId;
  name: string;
  epithet: string;
  lore: string;
  price: number;
  /** Degrees the display image is tilted on the dais. */
  tilt: number;
  alt: string;
  facts: readonly (readonly [string, string])[];
}

export const RELICS: readonly Relic[] = [
  {
    id: "katana",
    name: "Tsukidachi",
    epithet: "the Moon-Splitter",
    lore: "Forged from a fallen star in the ninth winter. It has never been drawn without cutting something.",
    price: 4200,
    tilt: 0,
    alt: "A curved katana with a misty temper line, a black-wrapped grip and a crimson tassel.",
    facts: [["Forged", "Eastern isles"], ["Sleeps", "Until moonrise"]],
  },
  {
    id: "spear",
    name: "Vaelthorn",
    epithet: "the Storm-Caller",
    lore: "Throw it and it comes back with weather.",
    price: 6800,
    tilt: 0,
    alt: "A tall rune-etched spear wreathed in blue lightning.",
    facts: [["Forged", "Above the clouds"], ["Answers to", "Its third name"]],
  },
  {
    id: "helm",
    name: "The Hollow Crown",
    epithet: "antlered war helm",
    lore: "Its king wore it for three hundred years. Nobody remembers his face, including him.",
    price: 2900,
    tilt: 0,
    alt: "A dark engraved helm crowned with black iron antlers.",
    facts: [["Forged", "The drowned court"], ["Fits", "Whoever is left"]],
  },
  {
    id: "bow",
    name: "Winterlark",
    epithet: "the frost bow",
    lore: "Its arrows arrive before their sound does.",
    price: 3600,
    tilt: 12,
    alt: "A pale recurve bow of carved bone, crusted with ice crystals.",
    facts: [["Carved", "Glacier bone"], ["Draw", "Only in silence"]],
  },
  {
    id: "shield",
    name: "The Last Gate",
    epithet: "lion aegis",
    lore: "It held one doorway for forty days. The doorway is gone. The shield is not.",
    price: 3100,
    tilt: 0,
    alt: "A round bronze shield with blue enamel rings and a roaring lion boss.",
    facts: [["Hammered", "A city with no walls"], ["Dents", "None it admits to"]],
  },
  {
    id: "grimoire",
    name: "The Unwritten",
    epithet: "a grimoire",
    lore: "Every page is blank until you need it. Then it is very full.",
    price: 5500,
    tilt: 0,
    alt: "An open leather grimoire with golden glyphs rising from its pages.",
    facts: [["Bound", "No one says in what"], ["Pages", "As many as needed"]],
  },
];

export interface Enchantment {
  id: EnchantId;
  name: string;
  effect: string;
  price: number;
  /** Linear-ish RGB used by the particle shader and aura. */
  tint: readonly [number, number, number];
}

export const ENCHANTMENTS: readonly Enchantment[] = [
  { id: "bare", name: "Bare", effect: "As it was made.", price: 0, tint: [0.86, 0.9, 1] },
  { id: "ember", name: "Ember", effect: "Burns what it touches. Never its bearer.", price: 900, tint: [1, 0.46, 0.12] },
  { id: "rime", name: "Rime", effect: "Each strike leaves winter behind.", price: 800, tint: [0.55, 0.9, 1] },
  { id: "tempest", name: "Tempest", effect: "Hums before lightning finds it.", price: 1200, tint: [0.66, 0.55, 1] },
  { id: "hollow", name: "Hollow", effect: "Takes a memory with every use. Yours.", price: 1500, tint: [0.5, 1, 0.66] },
];

export const relicById = (id: RelicId): Relic => RELICS.find((r) => r.id === id)!;
export const enchantById = (id: EnchantId): Enchantment => ENCHANTMENTS.find((e) => e.id === id)!;
export const marks = (n: number): string => `${n.toLocaleString("en-US")} marks`;
