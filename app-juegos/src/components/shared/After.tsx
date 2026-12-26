import { useEffect, useRef, useState } from "react";

// Runs onDone once, some seconds (`ms`, picked between two numbers) after it appears. Give it a new key to start again.
export function After({ ms, onDone }: { ms: { min: number; max: number }; onDone: () => void }) {
  const [wait] = useState(() => ms.min + Math.random() * (ms.max - ms.min));
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    const t = setTimeout(() => done.current(), wait);
    return () => clearTimeout(t);
  }, [wait]);
  return null;
}
