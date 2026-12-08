import { useLayoutEffect, useRef } from 'react';

// Animate surviving items from their previous position after a filter or sort.
export function useListMotion() {
  const containerRef = useRef(null);
  const previous = useRef(new Map());
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) { previous.current = new Map(); return; }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const next = new Map();
    container.querySelectorAll('[data-motion-id]').forEach((element) => {
      element.getAnimations().forEach((animation) => animation.cancel());
      const rect = element.getBoundingClientRect();
      const id = element.dataset.motionId;
      const old = previous.current.get(id);
      next.set(id, rect);
      if (!reduced && !old && previous.current.size > 0) {
        element.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 240, easing: 'ease-out' });
      } else if (!reduced && old) {
        const x = old.left - rect.left;
        const y = old.top - rect.top;
        if (x || y) element.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'translate(0, 0)' }], { duration: 280, easing: 'cubic-bezier(.2,.7,.2,1)' });
      }
    });
    previous.current = next;
  });
  return containerRef;
}
