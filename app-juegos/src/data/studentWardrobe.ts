// The mascot wardrobe: cosmetic items a student buys with coins (1 coin earned per XP) or unlocks
// with a badge, and puts on their mascot. Everything is an emoji layered on the mascot emoji, so
// there is no artwork to make. Prices are small on purpose: a few lessons and a quiz buys a first hat.
export type WardrobeSlot = "hat" | "face" | "held" | "bg";

export type WardrobeItem = {
  id: string;
  slot: WardrobeSlot;
  name: string;
  // The emoji drawn on the mascot (hat/face/held), or two colours for a background gradient.
  emoji?: string;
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
  { id: "hat_bow", slot: "hat", name: "Bow", emoji: "🎀", price: 25 },
  { id: "hat_cap", slot: "hat", name: "Cap", emoji: "🧢", price: 30 },
  { id: "hat_sun", slot: "hat", name: "Sun hat", emoji: "👒", price: 50 },
  { id: "hat_top", slot: "hat", name: "Top hat", emoji: "🎩", price: 60 },
  { id: "hat_grad", slot: "hat", name: "Graduation cap", emoji: "🎓", price: 80 },
  { id: "hat_crown", slot: "hat", name: "Crown", emoji: "👑", price: 0, unlockBadge: "level_5" },

  { id: "face_glasses", slot: "face", name: "Glasses", emoji: "👓", price: 30 },
  { id: "face_goggles", slot: "face", name: "Goggles", emoji: "🥽", price: 40 },
  { id: "face_shades", slot: "face", name: "Sunglasses", emoji: "🕶️", price: 50 },

  { id: "held_ball", slot: "held", name: "Football", emoji: "⚽", price: 35 },
  { id: "held_books", slot: "held", name: "Books", emoji: "📚", price: 40 },
  { id: "held_guitar", slot: "held", name: "Guitar", emoji: "🎸", price: 60 },
  { id: "held_wand", slot: "held", name: "Magic wand", emoji: "🪄", price: 70 },
  { id: "held_rocket", slot: "held", name: "Rocket", emoji: "🚀", price: 90 },
  { id: "held_trophy", slot: "held", name: "Trophy", emoji: "🏆", price: 0, unlockBadge: "sharpshooter" },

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

// Where each mascot's head is inside its circle, as percentages of the avatar size, so a hat sits ON the
// head (x = the centre of the head, top = where the head starts) and glasses land on the eyes (eyes = how
// far down). Most animals are centred, so the default fits; the table lists the ones that are not.
export type HeadSpot = { x: number; top: number; eyes: number; tilt?: number };
export const DEFAULT_HEAD: HeadSpot = { x: 50, top: 30, eyes: 48 };
export const MASCOT_HEAD: Record<string, HeadSpot> = {
  "🦄": { x: 43, top: 30, eyes: 47, tilt: -14 },
  "🐉": { x: 42, top: 33, eyes: 50, tilt: -10 },
  "🦖": { x: 44, top: 32, eyes: 49 },
  "🐢": { x: 40, top: 40, eyes: 56 },
  "🦈": { x: 46, top: 30, eyes: 50 },
  "🍕": { x: 50, top: 30, eyes: 52 },
};
export function headFor(mascot: string): HeadSpot {
  return MASCOT_HEAD[mascot] ?? DEFAULT_HEAD;
}
