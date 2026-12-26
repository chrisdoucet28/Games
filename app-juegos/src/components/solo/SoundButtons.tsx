import { useEffect, useState } from "react";
import { isMusicEnabled, onMusicEnabledChange, setMusicEnabled } from "../../lib/music";
import { isSoundEnabled, onSoundEnabledChange, setSoundEnabled } from "../../lib/sounds";
import { Icon } from "../shared/Icon";

// Music and sounds, each with its own on/off button, as in the classroom games' top bar.
export function SoundButtons({ compact = false }: { compact?: boolean }) {
  const [music, setMusic] = useState(isMusicEnabled);
  const [sound, setSound] = useState(isSoundEnabled);
  useEffect(() => onMusicEnabledChange(setMusic), []);
  useEffect(() => { const off = onSoundEnabledChange(setSound); return () => { off(); }; }, []);
  const button = (name: "Music" | "Sounds", on: boolean, toggle: () => void) => (
    <button type="button" aria-pressed={on} aria-label={name} title={`${name}: ${on ? "on" : "off"}`} onClick={toggle}
      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, background: on ? "rgba(255,255,255,.24)" : "rgba(0,0,0,.35)", color: "#FFFFFF", opacity: on ? 1 : 0.75, border: "none", borderRadius: 10, minHeight: 40, minWidth: 40, padding: compact ? 0 : "8px 10px", fontSize: 13, fontWeight: 800, fontFamily: "inherit", cursor: "pointer" }}>
      <Icon name={name === "Music" ? (on ? "musicOn" : "musicOff") : on ? "soundOn" : "soundOff"} size={16} />{!compact && ` ${name}`}
    </button>
  );
  return (
    <span style={{ display: "inline-flex", gap: 6 }}>
      {button("Music", music, () => setMusicEnabled(!music))}
      {button("Sounds", sound, () => setSoundEnabled(!sound))}
    </span>
  );
}
