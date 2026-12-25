import { useCallback, useEffect, useRef, useState } from "react";
import { setMusicSuspended } from "../lib/music";

// Turns speech into text with the browser's own speech recognition. ClassCade never gets the recording: the
// browser listens (Chrome and Safari may send the sound to Google or Apple) and only gives us the words.
type SpeechResult = ArrayLike<{ transcript: string }> & { isFinal: boolean };
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<SpeechResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
const Recognizer = (): (new () => Recognition) | undefined => {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as Record<string, new () => Recognition>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
export const canListen = () => Recognizer() !== undefined;

// "blocked" means speaking won't work here at all, so the game should offer typing.
export type SpeechProblem = "blocked" | "silent";

export function useSpeech(onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<SpeechProblem | null>(null);
  const current = useRef<Recognition | null>(null);
  const onTextRef = useRef(onText);
  useEffect(() => { onTextRef.current = onText; }, [onText]);

  const finish = useCallback(() => {
    current.current = null;
    setListening(false);
    setMusicSuspended(false);
  }, []);

  const start = useCallback(() => {
    const R = Recognizer();
    if (!R) { setProblem("blocked"); return; }
    if (current.current) return;
    const r = new R();
    let heard = false, failed = false;
    r.lang = "en-US";
    r.interimResults = true;
    r.continuous = false;
    r.onresult = e => {
      const text = Array.from(e.results).map(x => x[0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
      if (text) { heard = true; onTextRef.current(text); }
    };
    r.onerror = e => {
      failed = true;
      if (e.error !== "aborted") setProblem(e.error === "no-speech" ? "silent" : "blocked");
    };
    r.onend = () => {
      if (current.current !== r) return;
      if (!heard && !failed) setProblem("silent");
      finish();
    };
    setProblem(null);
    current.current = r;
    setListening(true);
    // The game's music would be heard as speech.
    setMusicSuspended(true);
    try { r.start(); } catch { setProblem("blocked"); finish(); }
  }, [finish]);

  const stop = useCallback(() => current.current?.stop(), []);
  // Leaving the question turns the microphone off.
  useEffect(() => () => {
    const r = current.current;
    if (r) { current.current = null; r.abort(); setMusicSuspended(false); }
  }, []);

  return { listening, problem, start, stop };
}
