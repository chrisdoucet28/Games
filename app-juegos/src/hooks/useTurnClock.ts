import { useEffect, useRef, useState } from "react";
import { playSound, type SoundName } from "../lib/sounds";
import { setMusicContext } from "../lib/music";

const TICK_STARTS_AT = 5;

// A countdown driven by ONE fixed start moment (a Date.now() value on this device) instead of a
// running "seconds left" counter like useTurnTimer. Time left is always recomputed as
// `seconds - (now - startedAt)`, so:
//   - it can never be restarted or extended by anything that re-renders, pauses or remounts the
//     component (the start moment doesn't change, so neither does the end moment);
//   - a slow or throttled tab doesn't drift, it just catches up on the next tick;
//   - two devices showing the same turn stay in step as long as they agree on how long ago it
//     started (Word Whack's phone tells the screen exactly that — see `turnClock` in liveSession).
// `startedAt === null` means "not started yet": the clock shows the full `seconds` and doesn't move.
// Hitting 0 holds at 0 (it never springs back to full) and calls onExpire exactly once per start.
export function useTurnClock(
  seconds: number, startedAt: number | null, onExpire: () => void,
  opts: { manageMusic?: boolean; expireSound?: SoundName | null } = {},
) {
  const { manageMusic = true, expireSound = "timesUp" } = opts;
  const compute = () => startedAt === null
    ? seconds
    : Math.max(0, seconds - Math.floor((Date.now() - startedAt) / 1000));
  const [timeLeft, setTimeLeft] = useState(compute);
  const onExpireRef = useRef(onExpire);
  useEffect(() => { onExpireRef.current = onExpire; }, [onExpire]);

  const running = startedAt !== null && timeLeft > 0;
  useEffect(() => {
    if (!manageMusic) return;
    if (running) setMusicContext("tension");
    return () => setMusicContext("gameplay");
  }, [running, manageMusic]);

  useEffect(() => {
    setTimeLeft(compute());
    if (startedAt === null) return;
    let last = compute();
    let expired = last <= 0;
    if (expired) { onExpireRef.current?.(); return; }
    const id = setInterval(() => {
      const now = compute();
      if (now === last) return;
      last = now;
      setTimeLeft(now);
      if (now <= 0) {
        if (expired) return;
        expired = true;
        clearInterval(id);
        if (expireSound) playSound(expireSound);
        onExpireRef.current?.();
      } else if (now <= TICK_STARTS_AT) {
        playSound("tick");
      }
    }, 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startedAt, seconds]);

  return { timeLeft };
}
