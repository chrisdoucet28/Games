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

// Slow speakers need time: the browser itself stops listening after about a second of silence, so we start it again
// until nothing new has been said for a while, or the student taps the button or Check.
const WAIT_FOR_FIRST_WORD = 12000;
const WAIT_AFTER_WORDS = 7000;
// Chrome on Android repeats words when it is asked to keep listening, so there we only start it again.
const keepsListening = () => !/Android/i.test(navigator.userAgent);

export function useSpeech(onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<SpeechProblem | null>(null);
  const current = useRef<Recognition | null>(null);
  const stopping = useRef(false);
  const onTextRef = useRef(onText);
  useEffect(() => { onTextRef.current = onText; }, [onText]);

  const quiet = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const finish = useCallback(() => {
    clearTimeout(quiet.current);
    current.current = null;
    setListening(false);
    setMusicSuspended(false);
  }, []);

  const start = useCallback(() => {
    const R = Recognizer();
    if (!R) { setProblem("blocked"); return; }
    if (current.current) return;
    let said = ""; // from the times it listened before this one
    let latest = "", ending = false, startedAt = 0, emptyEnds = 0;
    const r = new R();
    const waitFor = (ms: number) => {
      clearTimeout(quiet.current);
      quiet.current = setTimeout(() => { ending = true; r.stop(); }, ms);
    };
    r.lang = "en-US";
    r.interimResults = true;
    r.continuous = keepsListening();
    r.onresult = e => {
      const text = Array.from(e.results).map(x => x[0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
      if (!text || current.current !== r) return;
      if (text !== latest) waitFor(WAIT_AFTER_WORDS);
      latest = text;
      onTextRef.current(`${said} ${text}`.trim());
    };
    r.onerror = e => {
      if (e.error === "no-speech" || e.error === "aborted") return; // just silence: onend decides
      ending = true;
      // Words already heard are kept; the student can still say more or type.
      if (!said && !latest) setProblem("blocked");
    };
    r.onend = () => {
      if (current.current !== r) return;
      emptyEnds = latest || Date.now() - startedAt > 1500 ? 0 : emptyEnds + 1;
      said = `${said} ${latest}`.trim();
      latest = "";
      if (!ending && !stopping.current && emptyEnds < 3) {
        try { startedAt = Date.now(); r.start(); return; } catch { /* the browser refuses: stop here */ }
      }
      if (!said) setProblem(p => p ?? "silent");
      finish();
    };
    stopping.current = false;
    startedAt = Date.now();
    waitFor(WAIT_FOR_FIRST_WORD);
    setProblem(null);
    current.current = r;
    setListening(true);
    // The game's music would be heard as speech.
    setMusicSuspended(true);
    try { r.start(); } catch { setProblem("blocked"); finish(); }
  }, [finish]);

  const stop = useCallback(() => { stopping.current = true; current.current?.stop(); }, []);
  // Turns it off at once and keeps the words it has: for Check while it is still listening.
  const halt = useCallback(() => {
    const r = current.current;
    if (r) { finish(); r.abort(); }
  }, [finish]);
  // Leaving the question turns the microphone off.
  useEffect(() => () => {
    const r = current.current;
    clearTimeout(quiet.current);
    if (r) { current.current = null; r.abort(); setMusicSuspended(false); }
  }, []);

  return { listening, problem, start, stop, halt };
}
