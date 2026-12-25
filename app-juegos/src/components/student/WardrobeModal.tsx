import { useState } from "react";
import { MASCOT_OPTIONS } from "../../data/constants";
import { WARDROBE_ITEMS, WARDROBE_SLOTS, isAvailable, type WardrobeItem, type WardrobeSlot, type WardrobeState } from "../../data/studentWardrobe";
import { BADGES } from "../../data/studentRewards";
import { Icon } from "../shared/Icon";
import { StudentAvatar } from "./StudentAvatar";
import { WardrobeItemArt } from "./WardrobeArt";
import { MascotIcon } from "../shared/MascotArt";
import { MASCOT_ICON_BY_EMOJI } from "../shared/TeamIcon";

// Pick a mascot, spend coins on items, and put them on. Opened by tapping the mascot on the home
// page. `readOnly` is the teacher/admin preview: everything can be looked at, nothing is saved.
const INK = "#0C1E3D";
const SKY = "#0369A1";
type Tab = "mascot" | WardrobeSlot;

export function WardrobeModal({ wardrobe, mascot, coins, earnedBadges, readOnly, onChange, onClose }: {
  wardrobe: WardrobeState; mascot: string; coins: number; earnedBadges: Set<string>; readOnly: boolean;
  onChange: (next: WardrobeState) => void; onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>("hat");
  const [message, setMessage] = useState("");
  const badgeName = (id?: string) => BADGES.find(b => b.id === id)?.name ?? "a badge";

  const toggleEquip = (item: WardrobeItem) => {
    const on = wardrobe.equipped[item.slot] === item.id;
    const equipped = { ...wardrobe.equipped };
    if (on) delete equipped[item.slot]; else equipped[item.slot] = item.id;
    onChange({ ...wardrobe, equipped });
  };

  const tapItem = (item: WardrobeItem) => {
    setMessage("");
    if (readOnly) { setMessage("Preview only: nothing can be changed here."); return; }
    if (isAvailable(item, wardrobe, earnedBadges)) { toggleEquip(item); return; }
    if (item.unlockBadge) { setMessage(`Unlocked by the ${badgeName(item.unlockBadge)} badge.`); return; }
    if (coins < item.price) { setMessage(`You need ${item.price - coins} more coins for the ${item.name}. Lessons, quizzes and solo games earn coins.`); return; }
    const equipped = { ...wardrobe.equipped, [item.slot]: item.id };
    onChange({ ...wardrobe, owned: [...wardrobe.owned, item.id], spent: wardrobe.spent + item.price, equipped });
    setMessage(`You bought the ${item.name}!`);
  };

  const tabBtn = (t: Tab, label: string) => (
    <button key={t} type="button" onClick={() => { setTab(t); setMessage(""); }}
      style={{ flex: "1 1 auto", padding: "8px 10px", borderRadius: "10px", border: `2px solid ${tab === t ? SKY : "#E5E7EB"}`, background: tab === t ? "#E0F2FE" : "#FFFFFF", color: tab === t ? SKY : "#4B5563", fontWeight: 800, fontSize: "13px", cursor: "pointer" }}>
      {label}
    </button>
  );

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(10,15,30,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: "16px" }}>
      <div onClick={e => e.stopPropagation()} style={{ background: "#FFFFFF", color: INK, border: `3px solid ${INK}`, borderRadius: "20px", boxShadow: `5px 5px 0 ${INK}`, padding: "18px", maxWidth: "440px", width: "100%", maxHeight: "92vh", overflowY: "auto", fontFamily: "'Segoe UI',system-ui,sans-serif", colorScheme: "light" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", marginBottom: "10px" }}>
          <div style={{ fontWeight: 900, fontSize: "18px" }}>Your mascot</div>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", background: "#FEF3C7", color: "#92400E", border: "2px solid #F59E0B", borderRadius: "999px", padding: "4px 12px", fontWeight: 900, fontSize: "14px" }}>
            <Icon name="coin" size={15} /> {coins}
          </span>
        </div>
        <div style={{ display: "flex", justifyContent: "center", padding: "14px 0 12px" }}>
          <StudentAvatar mascot={mascot} equipped={wardrobe.equipped} size={110} />
        </div>

        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "12px" }}>
          {tabBtn("mascot", "Mascot")}
          {WARDROBE_SLOTS.map(s => tabBtn(s.slot, s.label))}
        </div>

        {tab === "mascot" ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6,1fr)", gap: "8px" }}>
            {MASCOT_OPTIONS.map(m => (
              <button key={m} type="button" aria-label={`Choose the ${MASCOT_ICON_BY_EMOJI[m]}`} aria-pressed={m === mascot} onClick={() => { if (readOnly) { setMessage("Preview only: nothing can be changed here."); return; } onChange({ ...wardrobe, mascot: m }); }}
                style={{ display: "flex", justifyContent: "center", padding: "7px 0", borderRadius: "12px", cursor: "pointer", background: m === mascot ? "#E0F2FE" : "#FFFFFF", border: `2px solid ${m === mascot ? SKY : "#E5E7EB"}` }}><MascotIcon name={MASCOT_ICON_BY_EMOJI[m]} size={36} /></button>
            ))}
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(92px,1fr))", gap: "8px" }}>
            {WARDROBE_ITEMS.filter(i => i.slot === tab).map(item => {
              const have = isAvailable(item, wardrobe, earnedBadges);
              const wearing = wardrobe.equipped[item.slot] === item.id;
              return (
                <button key={item.id} type="button" onClick={() => tapItem(item)}
                  style={{ padding: "10px 6px", borderRadius: "12px", cursor: "pointer", textAlign: "center", background: wearing ? "#E0F2FE" : "#FFFFFF", border: `2px solid ${wearing ? SKY : "#E5E7EB"}`, color: INK }}>
                  <div style={{ height: "46px", display: "flex", alignItems: "center", justifyContent: "center", opacity: have || coins >= item.price ? 1 : 0.5 }}>
                    {item.slot !== "bg" ? <WardrobeItemArt id={item.id} slot={item.slot} size={48} /> : <span style={{ width: "30px", height: "30px", borderRadius: "50%", background: `linear-gradient(160deg,${item.colors?.[0]},${item.colors?.[1]})`, display: "inline-block" }} />}
                  </div>
                  <div style={{ fontSize: "12px", fontWeight: 800, marginTop: "4px" }}>{item.name}</div>
                  <div style={{ fontSize: "11px", fontWeight: 800, marginTop: "2px", color: wearing ? SKY : have ? "#15803D" : "#6B7280" }}>
                    {wearing ? "Wearing" : have ? "Owned" : item.unlockBadge ? `Badge: ${badgeName(item.unlockBadge)}` : `${item.price} coins`}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {message && <div role="status" style={{ marginTop: "12px", fontSize: "13px", fontWeight: 700, color: "#92400E", background: "#FEF3C7", borderRadius: "10px", padding: "8px 12px" }}>{message}</div>}
        <button type="button" onClick={onClose} style={{ marginTop: "14px", width: "100%", background: INK, color: "#FFFFFF", border: "none", borderRadius: "12px", padding: "12px", fontWeight: 900, fontSize: "15px", cursor: "pointer" }}>Done</button>
        <div style={{ marginTop: "8px", textAlign: "center", fontSize: "11.5px", color: "#6B7280" }}>You earn 1 coin for every XP point.</div>
      </div>
    </div>
  );
}
