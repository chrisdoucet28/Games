import type { ReactNode } from "react";

// Word Whack's "turn your phone sideways" message, shared by the classroom phone and the solo game.
export function TurnPhonePrompt({ children }: { children: ReactNode }) {
  return (
    <>
      <style>{`@keyframes wwRotatePhone{0%,15%{transform:rotate(0deg)}45%,65%{transform:rotate(-90deg)}85%,100%{transform:rotate(-90deg)}}`}</style>
      <div style={{ fontSize: "56px", marginBottom: "18px", display: "inline-block", animation: "wwRotatePhone 2.2s ease-in-out infinite" }}>📱</div>
      <div style={{ fontWeight: "900", fontSize: "20px", color: "#BEF264", marginBottom: "8px" }}>Turn your phone sideways!</div>
      <div style={{ fontSize: "14px", color: "#D9F99D", lineHeight: 1.6 }}>{children}</div>
    </>
  );
}
