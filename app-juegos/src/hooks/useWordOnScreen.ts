import { useEffect, useState } from "react";

// Phone mode's rule for a secret word: it only goes on the big screen when the teacher taps "Show the word here".
// It used to appear by itself as soon as no phone was left to answer, so one phone falling asleep for a second showed
// the word to the student who had to guess it (a real class, Dec 2026).
// `noPhone`: nobody can answer on a phone right now. `turn`: changes with every new turn or word, which hides it again.
export function useWordOnScreen(noPhone: boolean, turn: string) {
  const [shownFor, setShownFor] = useState<string | null>(null);
  // A phone is back: forget the tap, or the next lost connection would show the word by itself again.
  useEffect(() => { if (!noPhone) setShownFor(null); }, [noPhone]);
  return { shown: noPhone && shownFor === turn, show: () => setShownFor(turn) };
}
