import type { ReactNode } from "react";

// The wardrobe drawings, in the same glossy style and units as the 24x24 mascots in MascotArt.tsx.
// Hats: 0,0 is the middle of the brim and the hat goes up from there, about 12 wide. Face: 0,0 is the
// point between the eyes, which are 3.3 to each side. Held: 0,0 is the middle of the item, about 11 tall.
// Gradient ids are fixed per item, which is safe for the reason explained in MascotArt.tsx.
const INK = "#1E293B";

const lenses = (fill: string, opacity: number, stroke: string) => (
  <>
    <path d="M-6.2,-0.4 L-8.4,-1.1 M6.2,-0.4 L8.4,-1.1" stroke={stroke} strokeWidth="0.9" strokeLinecap="round" />
    <circle cx="-3.4" cy="0" r="2.75" fill={fill} fillOpacity={opacity} stroke={stroke} strokeWidth="0.95" />
    <circle cx="3.4" cy="0" r="2.75" fill={fill} fillOpacity={opacity} stroke={stroke} strokeWidth="0.95" />
    <path d="M-0.8,-0.5 Q0,-1.1 0.8,-0.5" stroke={stroke} strokeWidth="0.95" fill="none" />
  </>
);

const WARDROBE_ART: Record<string, ReactNode> = {
  hat_bow: (
    <g transform="translate(0,-1)">
      <path d="M0,0 C-2,-3.6 -6.4,-4 -6.4,-1.8 V1.8 C-6.4,4 -2,3.6 0,0 Z" fill="#F472B6" />
      <path d="M0,0 C2,-3.6 6.4,-4 6.4,-1.8 V1.8 C6.4,4 2,3.6 0,0 Z" fill="#F472B6" />
      <path d="M-1.5,0 L-5,-1.2 M-1.5,0.4 L-5,1.3 M1.5,0 L5,-1.2 M1.5,0.4 L5,1.3" stroke="#DB2777" strokeWidth="0.6" strokeLinecap="round" />
      <circle r="1.6" fill="#DB2777" /><circle cx="-0.5" cy="-0.5" r="0.45" fill="#FBCFE8" />
    </g>
  ),
  hat_cap: (
    <>
      <path d="M-5.6,0.4 C-5.8,-7.6 5.8,-7.6 5.6,0.4 Z" fill="#3B82F6" />
      <path d="M-1.9,-5.3 C-2.8,-3.5 -3,-1.5 -2.9,0.3 M1.9,-5.3 C2.8,-3.5 3,-1.5 2.9,0.3" stroke="#1D4ED8" strokeWidth="0.5" fill="none" />
      <path d="M-5.9,0.8 C-5.6,-1.6 5,-1.8 9.8,0.6 C10.2,1.7 6,1.7 0,1.5 C-3,1.4 -5.9,1.8 -5.9,0.8 Z" fill="#1D4ED8" />
      <circle cy="-5.7" r="0.8" fill="#1D4ED8" /><ellipse cx="-3.2" cy="-3.6" rx="0.7" ry="1.3" fill="#FFFFFF" opacity="0.45" transform="rotate(25 -3.2 -3.6)" />
    </>
  ),
  hat_sun: (
    <>
      <ellipse rx="9.4" ry="2.1" fill="#EAB308" /><ellipse cy="-0.4" rx="9.2" ry="1.8" fill="#FDE68A" />
      <path d="M-5,-0.6 C-5,-7.2 5,-7.2 5,-0.6 C3,0.5 -3,0.5 -5,-0.6 Z" fill="#FCD34D" />
      <path d="M-5.1,-2.2 C-3,-1 3,-1 5.1,-2.2 L5,-0.5 C3,0.6 -3,0.6 -5,-0.5 Z" fill="#EF4444" />
      <circle cx="3.6" cy="-1.5" r="1.3" fill="#FFFFFF" /><circle cx="3.6" cy="-1.5" r="0.55" fill="#F59E0B" />
    </>
  ),
  hat_top: (
    <>
      <path d="M-4.3,-0.3 L-4.8,-8 C-3,-8.9 3,-8.9 4.8,-8 L4.3,-0.3 Z" fill="#334155" />
      <ellipse cy="-8" rx="4.8" ry="0.9" fill="#475569" />
      <path d="M-4.45,-2.8 C-2,-2 2,-2 4.45,-2.8 L4.3,-0.4 H-4.3 Z" fill="#DC2626" />
      <ellipse rx="7.4" ry="1.5" fill={INK} /><path d="M-4.3,-0.6 C-2,0.2 2,0.2 4.3,-0.6" stroke="#475569" strokeWidth="0.5" fill="none" />
      <path d="M-3.3,-7 L-3.1,-3.8" stroke="#FFFFFF" strokeWidth="0.8" strokeLinecap="round" opacity="0.35" />
    </>
  ),
  hat_grad: (
    <>
      <path d="M-4.8,-3.4 V0.2 C-3,1.6 3,1.6 4.8,0.2 V-3.4 Z" fill="#1E3A8A" />
      <path d="M0,-7.2 L9,-4 L0,-0.9 L-9,-4 Z" fill="#2563EB" stroke="#1E3A8A" strokeWidth="0.5" strokeLinejoin="round" />
      <path d="M0,-4 L7,-3.3 V-0.3" stroke="#FBBF24" strokeWidth="0.7" fill="none" strokeLinecap="round" />
      <circle cy="-4" r="0.7" fill="#FBBF24" /><path d="M6.2,-0.4 H7.8 L8.2,2.2 H5.8 Z" fill="#FBBF24" />
    </>
  ),
  hat_crown: (
    <>
      <path d="M-5.6,0.4 L-6.6,-5.6 L-3.1,-2.9 L0,-7.4 L3.1,-2.9 L6.6,-5.6 L5.6,0.4 C3,1.3 -3,1.3 -5.6,0.4 Z" fill="#FBBF24" stroke="#D97706" strokeWidth="0.5" strokeLinejoin="round" />
      <circle cx="-6.6" cy="-5.8" r="0.85" fill="#F87171" /><circle cy="-7.6" r="1" fill="#60A5FA" /><circle cx="6.6" cy="-5.8" r="0.85" fill="#F87171" />
      <circle cy="-1.1" r="1" fill="#EF4444" /><circle cx="-3.3" cy="-0.9" r="0.7" fill="#22C55E" /><circle cx="3.3" cy="-0.9" r="0.7" fill="#22C55E" />
    </>
  ),

  face_glasses: lenses("#E0F2FE", 0.3, INK),
  face_goggles: (
    <>
      <path d="M-9,-0.8 L-6.2,-1 V1.4 L-9,1 Z M9,-0.8 L6.2,-1 V1.4 L9,1 Z" fill="#334155" />
      <path d="M-4.6,-3 H4.6 C7.4,-3 7.4,3 4.8,3 C2.6,3 1.6,1.6 0,1.6 C-1.6,1.6 -2.6,3 -4.8,3 C-7.4,3 -7.4,-3 -4.6,-3 Z" fill="#67E8F9" fillOpacity="0.5" stroke="#0E7490" strokeWidth="1" />
      <path d="M-5,-1.6 L-3.4,-1.9" stroke="#FFFFFF" strokeWidth="0.7" strokeLinecap="round" />
    </>
  ),
  face_shades: (
    <>
      <path d="M-6.4,-1.6 L-8.4,-2 M6.4,-1.6 L8.4,-2" stroke={INK} strokeWidth="0.9" strokeLinecap="round" />
      <path d="M-6.8,-2.2 H6.8 L6.4,0.6 C6,3.4 1.6,3.4 0.9,-0.6 H-0.9 C-1.6,3.4 -6,3.4 -6.4,0.6 Z" fill={INK} />
      <path d="M-5.2,-1 L-3.8,1 M2.4,-1 L3.8,1" stroke="#94A3B8" strokeWidth="0.8" strokeLinecap="round" />
    </>
  ),

  held_ball: (
    <>
      <circle r="4.8" fill="#FFFFFF" stroke={INK} strokeWidth="0.6" />
      <path d="M0,-1.9 L1.8,-0.6 L1.1,1.6 H-1.1 L-1.8,-0.6 Z" fill={INK} />
      <path d="M0,-1.9 V-3.6 M1.8,-0.6 L3.6,-1.2 M1.1,1.6 L2.2,3.1 M-1.1,1.6 L-2.2,3.1 M-1.8,-0.6 L-3.6,-1.2" stroke={INK} strokeWidth="0.6" />
      <path d="M-1.5,-4.5 L0,-3.4 L1.5,-4.5 Z M4.7,-0.9 L3.5,-1.3 L3.9,-2.8 Z M-4.7,-0.9 L-3.5,-1.3 L-3.9,-2.8 Z M3.3,3.4 L2.1,3 L1.4,4.5 Z M-3.3,3.4 L-2.1,3 L-1.4,4.5 Z" fill={INK} />
    </>
  ),
  held_books: (
    <>
      <rect x="-5" y="1.8" width="10" height="3" rx="0.6" fill="#EF4444" /><rect x="-3.6" y="2.4" width="8.6" height="1.8" fill="#FFF7ED" />
      <rect x="-4.4" y="-1.3" width="9.6" height="3" rx="0.6" fill="#3B82F6" /><rect x="-3" y="-0.7" width="8.2" height="1.8" fill="#FFF7ED" />
      <rect x="-5" y="-4.4" width="9.4" height="3" rx="0.6" fill="#22C55E" /><rect x="-3.6" y="-3.8" width="8" height="1.8" fill="#FFF7ED" />
    </>
  ),
  held_guitar: (
    <g transform="rotate(32)">
      <rect x="-0.7" y="-7" width="1.4" height="7" fill="#78350F" /><rect x="-1.3" y="-8.4" width="2.6" height="2" rx="0.5" fill="#451A03" />
      <path d="M0,-1.8 C2.8,-1.8 2.6,0.2 2.4,0.9 C4.6,2 4.2,6 0,6 C-4.2,6 -4.6,2 -2.4,0.9 C-2.6,0.2 -2.8,-1.8 0,-1.8 Z" fill="#F59E0B" stroke="#B45309" strokeWidth="0.5" />
      <circle cy="1.6" r="1.2" fill="#78350F" /><rect x="-1.4" y="3.8" width="2.8" height="0.7" rx="0.3" fill="#78350F" />
      <path d="M-0.3,-6.6 V4 M0.3,-6.6 V4" stroke="#FEF3C7" strokeWidth="0.18" />
    </g>
  ),
  held_wand: (
    <>
      <path d="M-3.6,5 L1.3,-1.7" stroke={INK} strokeWidth="1.5" strokeLinecap="round" /><path d="M-3.6,5 L-2.9,4" stroke="#F8FAFC" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M2.4,-6.6 L3.6,-4.3 L6.1,-3.9 L4.3,-2.1 L4.7,0.4 L2.4,-0.8 L0.1,0.4 L0.5,-2.1 L-1.3,-3.9 L1.2,-4.3 Z" fill="#FDE047" stroke="#D97706" strokeWidth="0.4" strokeLinejoin="round" />
      <circle cx="-2.6" cy="-2.4" r="0.6" fill="#F472B6" /><circle cx="4.6" cy="3" r="0.6" fill="#38BDF8" />
    </>
  ),
  held_rocket: (
    <g transform="rotate(30)">
      <path d="M-1.4,3.4 C-1.4,5.2 -0.6,5.6 0,7 C0.6,5.6 1.4,5.2 1.4,3.4 Z" fill="#F59E0B" />
      <path d="M-2.2,0.4 L-4.2,3.6 L-1.8,3 Z M2.2,0.4 L4.2,3.6 L1.8,3 Z" fill="#DC2626" />
      <path d="M0,-6.6 C3.2,-3.6 3,0.6 1.9,3.6 H-1.9 C-3,0.6 -3.2,-3.6 0,-6.6 Z" fill="#F1F5F9" stroke="#94A3B8" strokeWidth="0.4" />
      <path d="M0,-6.6 C1.2,-5.5 1.9,-4.4 2.2,-3.2 H-2.2 C-1.9,-4.4 -1.2,-5.5 0,-6.6 Z" fill="#EF4444" />
      <circle cy="-0.9" r="1.2" fill="#38BDF8" stroke="#475569" strokeWidth="0.5" />
    </g>
  ),
  held_trophy: (
    <>
      <path d="M-2.8,-4 H-5 C-5,-1 -3.8,0.2 -2,0.4 M2.8,-4 H5 C5,-1 3.8,0.2 2,0.4" stroke="#D97706" strokeWidth="0.9" fill="none" />
      <path d="M-3.4,-5 H3.4 C3.4,-0.6 2.2,1.4 0,1.6 C-2.2,1.4 -3.4,-0.6 -3.4,-5 Z" fill="#FBBF24" />
      <path d="M-2.2,-4 C-2.2,-2 -1.8,-0.8 -1.2,0" stroke="#FEF3C7" strokeWidth="0.7" fill="none" strokeLinecap="round" />
      <rect x="-0.7" y="1.4" width="1.4" height="2" fill="#D97706" /><rect x="-2.8" y="3.2" width="5.6" height="1.9" rx="0.5" fill="#78350F" />
    </>
  ),
};

// One item on its own, for the shop.
const FRAME = { hat: "-10.5 -12.5 21 21", face: "-10 -10 20 20", held: "-8.5 -8.5 17 17", bg: "0 0 1 1" };
export function WardrobeItemArt({ id, slot, size }: { id: string; slot: keyof typeof FRAME; size: number }) {
  return <svg width={size} height={size} viewBox={FRAME[slot]} aria-hidden="true">{WARDROBE_ART[id]}</svg>;
}

// The bare drawing, for placing on a mascot inside another SVG (StudentAvatar).
export function WardrobePiece({ id }: { id: string }) {
  return <>{WARDROBE_ART[id]}</>;
}
