// Reads a text with the phone's or computer's own voice: free, and nothing is sent to ClassCade.
export const canReadAloud = () => typeof window !== "undefined" && "speechSynthesis" in window;

export function stopReading() {
  if (canReadAloud()) window.speechSynthesis.cancel();
}

// `voice` 0, 1, 2… gives each computer player its own pitch.
export function readAloud(text: string, voice = 0) {
  if (!canReadAloud()) return;
  stopReading();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  u.rate = 0.9;
  u.pitch = [1, 1.35, 0.7][voice % 3];
  window.speechSynthesis.speak(u);
}
