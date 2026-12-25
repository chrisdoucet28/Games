import { useEffect } from "react";
import type { SelfPlay } from "../types";

// A student playing alone (GameProps.selfPlay) sees the solo result page instead of the game's own final screen.
export function useSelfFinish(selfPlay: SelfPlay | undefined, over: boolean, outcome: () => Parameters<SelfPlay["onFinish"]>[0]) {
  useEffect(() => {
    if (selfPlay && over) selfPlay.onFinish(outcome());
    // Only the moment the game ends matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
}
