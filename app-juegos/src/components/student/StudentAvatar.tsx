import { WARDROBE_BY_ID, headFor, type Equipped } from "../../data/studentWardrobe";
import { MascotIcon } from "../shared/MascotArt";
import { MASCOT_ICON_BY_EMOJI } from "../shared/TeamIcon";
import { WardrobePiece } from "./WardrobeArt";

// The student's mascot (the same drawn characters the games use) with whatever they are wearing. One
// SVG in the mascot's own 24x24 units, so an outfit lands on the same spot at any size.
export function StudentAvatar({ mascot, equipped, size }: { mascot: string; equipped: Equipped; size: number }) {
  const bg = equipped.bg ? WARDROBE_BY_ID.get(equipped.bg) : undefined;
  const name = MASCOT_ICON_BY_EMOJI[mascot] ?? "fox";
  const { hat, face } = headFor(name);
  return (
    <svg width={size} height={size} viewBox="-4.5 -5.2 33 33" aria-hidden="true"
      style={{ display: "block", overflow: "visible", borderRadius: "50%", background: bg?.colors ? `linear-gradient(160deg,${bg.colors[0]},${bg.colors[1]})` : "#FFFFFF" }}>
      <MascotIcon name={name} size={24} />
      {equipped.face && <g transform={`translate(${face.x},${face.y}) scale(${face.scale})`}><WardrobePiece id={equipped.face} /></g>}
      {equipped.hat && <g transform={`translate(${hat.x},${hat.y}) scale(${hat.scale})`}><WardrobePiece id={equipped.hat} /></g>}
      {equipped.held && <g transform="translate(23,21.5)"><WardrobePiece id={equipped.held} /></g>}
    </svg>
  );
}
