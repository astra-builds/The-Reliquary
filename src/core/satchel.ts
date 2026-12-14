import { ENCHANTMENTS, RELICS, enchantById, relicById, type EnchantId, type RelicId } from "../data/relics";

export interface Claim {
  relic: RelicId;
  enchant: EnchantId;
}

const KEY = "reliquary:satchel";
const listeners = new Set<() => void>();

function load(): Claim[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (c): c is Claim => RELICS.some((r) => r.id === c?.relic) && ENCHANTMENTS.some((e) => e.id === c?.enchant),
    );
  } catch {
    return [];
  }
}

let items: Claim[] = load();

function commit(next: Claim[]): void {
  items = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* private mode: the satchel lasts until the tab closes */
  }
  listeners.forEach((fn) => fn());
}

export const satchel = {
  get items(): readonly Claim[] {
    return items;
  },
  get total(): number {
    return items.reduce((sum, c) => sum + priceOf(c), 0);
  },
  has: (relic: RelicId): Claim | undefined => items.find((c) => c.relic === relic),
  /** One of each relic exists: claiming again replaces its enchantment. */
  claim(relic: RelicId, enchant: EnchantId): void {
    commit([...items.filter((c) => c.relic !== relic), { relic, enchant }]);
  },
  release(relic: RelicId): void {
    commit(items.filter((c) => c.relic !== relic));
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    fn();
    return () => listeners.delete(fn);
  },
};

export const priceOf = (c: Claim): number => relicById(c.relic).price + enchantById(c.enchant).price;
