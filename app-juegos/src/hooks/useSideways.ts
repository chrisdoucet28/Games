import { useEffect, useState } from "react";

// Sideways = the viewport is wider than it is tall. Checked straight from the window size (plus
// the orientation media query) on every resize/orientation event, rather than trusting
// orientation-change events alone, which some in-app browsers never fire.
function readSideways(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerWidth > window.innerHeight || window.matchMedia("(orientation: landscape)").matches;
}

export function useSideways(): boolean {
  const [sideways, setSideways] = useState(readSideways);
  useEffect(() => {
    const update = () => setSideways(readSideways());
    const mq = window.matchMedia("(orientation: landscape)");
    mq.addEventListener("change", update);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      mq.removeEventListener("change", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);
  return sideways;
}
