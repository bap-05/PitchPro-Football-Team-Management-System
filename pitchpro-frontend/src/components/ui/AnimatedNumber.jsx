import { useEffect, useRef, useState } from 'react';

export function AnimatedNumber({ value, decimals = 0, suffix = '' }) {
  const [display, setDisplay] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches ? value : 0);
  const current = useRef(display);
  useEffect(() => {
    if (value == null) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const frame = requestAnimationFrame(() => { current.current = value; setDisplay(value); });
      return () => cancelAnimationFrame(frame);
    }
    let frame;
    let start;
    const from = current.current ?? 0;
    const animate = (time) => {
      if (start === undefined) start = time;
      const progress = Math.min((time - start) / 500, 1);
      current.current = from + (value - from) * (1 - (1 - progress) ** 3);
      setDisplay(current.current);
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  if (value == null) return '—';
  return <span aria-label={`${value.toFixed(decimals)}${suffix}`}><span aria-hidden="true">{display.toFixed(decimals)}{suffix}</span></span>;
}
