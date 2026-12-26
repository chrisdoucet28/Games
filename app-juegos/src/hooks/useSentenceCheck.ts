import { useState } from "react";
import type { PhoneProblem } from "../lib/phoneCheck";

// Tapping Submit checks the sentence. With a problem, the tip appears and nothing is sent yet. From then on the
// tip follows what the student types, so it goes away when the sentence is fixed. `key` says which box it belongs to (a phone can have several orders or bounties open).
export function useSentenceCheck() {
  const [shownFor, setShownFor] = useState<string | null>(null);
  return {
    tipFor: (key: string, problem: PhoneProblem | null) => (shownFor === key ? problem : null),
    trySend: (key: string, problem: PhoneProblem | null, send: () => void) => {
      setShownFor(problem ? key : null);
      if (!problem) send();
    },
    sendAnyway: (send: () => void) => { setShownFor(null); send(); },
  };
}
