import { Icon } from "./Icon";

// Stays at the top while the page scrolls, so leaving a page with a long topic list never means
// scrolling to the end of it first.
export function BackBar({ isStudent }: { isStudent: boolean }) {
  return (
    <nav style={{ position: "sticky", top: 0, zIndex: 20, background: "#0C1E3D", padding: "6px 12px" }}>
      <a href="/" style={{ display: "inline-flex", alignItems: "center", gap: "8px", minHeight: "44px", padding: "0 10px", color: "#FFFFFF", fontSize: "15px", fontWeight: 800, textDecoration: "none" }}>
        <Icon name="back" size={14} color="#FFFFFF" /> {isStudent ? "Back to my page" : "Back to ClassCade"}
      </a>
    </nav>
  );
}
