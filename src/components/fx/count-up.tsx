"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Animates the first number inside a formatted string, keeping its prefix/suffix and formatting:
 * "$13,050.00" → counts 0 → 13,050.00; "278.6 gal", "7.4 MPG", "3" all work.
 */
export function CountUp({ text, duration = 900 }: { text: string; duration?: number }) {
  const match = text.match(/-?[\d,]*\.?\d+/);
  const [shown, setShown] = useState(() => (match ? format(0) : text));
  const done = useRef(false);

  function format(v: number) {
    if (!match) return text;
    const raw = match[0];
    const decimals = raw.includes(".") ? raw.split(".")[1].length : 0;
    const num = v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: raw.includes(",") || Math.abs(v) >= 1000 });
    return text.slice(0, match.index) + num + text.slice((match.index ?? 0) + raw.length);
  }

  useEffect(() => {
    if (!match) return;
    const target = Number(match[0].replace(/,/g, ""));
    if (done.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !target) {
      setShown(text);
      return;
    }
    done.current = true;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - k, 4); // ease-out
      setShown(k < 1 ? format(target * eased) : text);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return <span className="tabular-nums">{shown}</span>;
}
