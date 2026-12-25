import type { MascotName } from "../components/shared/MascotArt";

// The mascot wardrobe: cosmetic items a student buys with coins (1 coin earned per XP) or unlocks
// with a badge, and puts on their mascot. The drawings are in
// components/student/WardrobeArt.tsx, by item id. Prices are small on purpose: a few lessons and a quiz buys a first hat.
export type WardrobeSlot = "hat" | "face" | "held" | "bg";

export type WardrobeItem = {
  id: string;
  slot: WardrobeSlot;
  name: string;
  // Backgrounds only: the two colours of the gradient. Everything else is drawn in WardrobeArt.tsx.
  colors?: [string, string];
  price: number;
  // A badge id that unlocks this item for free instead of buying it (see studentRewards BADGES).
  unlockBadge?: string;
};

export const WARDROBE_SLOTS: { slot: WardrobeSlot; label: string }[] = [
  { slot: "hat", label: "Hats" },
  { slot: "face", label: "Face" },
  { slot: "held", label: "Holding" },
  { slot: "bg", label: "Background" },
];

export const WARDROBE_ITEMS: WardrobeItem[] = [
  { id: "hat_bow", slot: "hat", name: "Bow", price: 25 },
  { id: "hat_cap", slot: "hat", name: "Cap", price: 30 },
  { id: "hat_sun", slot: "hat", name: "Sun hat", price: 50 },
  { id: "hat_top", slot: "hat", name: "Top hat", price: 60 },
  { id: "hat_grad", slot: "hat", name: "Graduation cap", price: 80 },
  { id: "hat_crown", slot: "hat", name: "Crown", price: 0, unlockBadge: "level_5" },

  { id: "face_glasses", slot: "face", name: "Glasses", price: 30 },
  { id: "face_goggles", slot: "face", name: "Goggles", price: 40 },
  { id: "face_shades", slot: "face", name: "Sunglasses", price: 50 },

  { id: "held_ball", slot: "held", name: "Football", price: 35 },
  { id: "held_books", slot: "held", name: "Books", price: 40 },
  { id: "held_guitar", slot: "held", name: "Guitar", price: 60 },
  { id: "held_wand", slot: "held", name: "Magic wand", price: 70 },
  { id: "held_rocket", slot: "held", name: "Rocket", price: 90 },
  { id: "held_trophy", slot: "held", name: "Trophy", price: 0, unlockBadge: "sharpshooter" },

  { id: "bg_sunrise", slot: "bg", name: "Sunrise", colors: ["#FDBA74", "#F472B6"], price: 25 },
  { id: "bg_ocean", slot: "bg", name: "Ocean", colors: ["#67E8F9", "#2563EB"], price: 25 },
  { id: "bg_forest", slot: "bg", name: "Forest", colors: ["#BEF264", "#16A34A"], price: 25 },
  { id: "bg_grape", slot: "bg", name: "Grape", colors: ["#E9D5FF", "#7C3AED"], price: 40 },
  { id: "bg_night", slot: "bg", name: "Night sky", colors: ["#6366F1", "#1E1B4B"], price: 40 },
  { id: "bg_gold", slot: "bg", name: "Gold", colors: ["#FDE68A", "#D97706"], price: 80 },
];

export const WARDROBE_BY_ID = new Map(WARDROBE_ITEMS.map(i => [i.id, i]));

export type Equipped = Partial<Record<WardrobeSlot, string>>;

export type WardrobeState = {
  mascot: string | null;
  equipped: Equipped;
  owned: string[];
  spent: number;
};

export const EMPTY_WARDROBE: WardrobeState = { mascot: null, equipped: {}, owned: [], spent: 0 };

// Can the student wear this? Bought, or unlocked by an earned badge.
export function isAvailable(item: WardrobeItem, w: WardrobeState, earnedBadges: Set<string>): boolean {
  return w.owned.includes(item.id) || (!!item.unlockBadge && earnedBadges.has(item.unlockBadge));
}

// Where each mascot wears things, in MascotArt's 24x24 units: the hat's brim, and the point between the
// eyes. Most share the same round head, so the default fits; the table lists the others.
type Spot = { x: number; y: number; scale: number };
export type HeadSpot = { hat: Spot; face: Spot };
const spot = (hatY: number, hatScale: number, eyesY: number, eyesScale: number): HeadSpot =>
  ({ hat: { x: 12, y: hatY, scale: hatScale }, face: { x: 12, y: eyesY, scale: eyesScale } });
const DEFAULT_HEAD = spot(5.8, 1, 12, 1);
const MASCOT_HEAD: Partial<Record<MascotName, HeadSpot>> = {
  robot: spot(11, 1, 14.5, 1),
  frog: spot(5, 0.9, 7.6, 1),
  lion: spot(2.6, 1, 11.5, 0.85),
  penguin: spot(5.8, 1, 12.3, 0.92),
  butterfly: spot(10.2, 0.6, 11.9, 0.5),
  octopus: spot(3.8, 1, 10, 1),
  turtle: spot(15.4, 0.6, 17.6, 0.72),
  owl: spot(5.8, 1, 12.3, 1.05),
  pizza: spot(6.6, 0.75, 12.6, 0.85),
  alien: spot(5.6, 0.9, 12, 1.08),
  panda: spot(5.8, 1, 12.1, 1.05),
  ghost: spot(4.8, 0.95, 12.5, 0.92),
  ninja: spot(5.8, 1, 11.1, 0.92),
};
export function headFor(mascot: MascotName): HeadSpot {
  return MASCOT_HEAD[mascot] ?? DEFAULT_HEAD;
}
