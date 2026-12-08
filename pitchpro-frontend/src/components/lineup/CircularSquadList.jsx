import { useEffect, useRef, useState } from 'react';
import { CardContent } from '../ui/Card';

// Repeat the same interactive rows on either side and silently recenter scrolling.
export function CircularSquadList({ children }) {
  const containerRef = useRef(null);
  const segmentRef = useRef(null);
  const [copies, setCopies] = useState(1);
  const loop = copies > 1;

  useEffect(() => {
    const container = containerRef.current;
    const segment = segmentRef.current;
    if (!container || !segment) return undefined;
    const measure = () => {
      const style = getComputedStyle(container);
      const available = container.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const height = segment.offsetHeight;
      if (available > 0 && height > 0) {
        // Leave enough repeated content on each side, even when the list fits
        // within the taller board, so it can still scroll in both directions.
        setCopies(segment.children.length > 1 ? Math.max(5, Math.ceil(available / height) + 4) : 1);
      }
    };
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(segment);
    measure();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const segment = segmentRef.current;
    if (!container || !segment || !loop) return undefined;
    const frame = requestAnimationFrame(() => { container.scrollTop = segment.offsetHeight * 2; });
    return () => cancelAnimationFrame(frame);
  }, [loop, copies]);

  const handleScroll = (event) => {
    const container = event.currentTarget;
    const height = segmentRef.current?.offsetHeight || 0;
    if (!loop || !height) return;
    if (container.scrollTop < height) {
      container.scrollTop += Math.ceil((height - container.scrollTop) / height) * height;
    } else if (container.scrollTop >= height * 3) {
      container.scrollTop -= (Math.floor((container.scrollTop - height * 3) / height) + 1) * height;
    }
  };

  return (
    <CardContent
      ref={containerRef}
      onScroll={handleScroll}
      className="max-h-[65dvh] overflow-y-auto p-4 xl:min-h-0 xl:max-h-none xl:flex-1 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-emerald-500"
      role="region"
      aria-label={loop ? 'Danh sách cầu thủ cuộn vòng' : 'Danh sách cầu thủ'}
      tabIndex={0}
    >
      {Array.from({ length: copies }, (_, copy) => copy).map((copy) => (
        <div key={copy} ref={copy === 0 ? segmentRef : undefined} className="space-y-2 pb-2">
          {children}
        </div>
      ))}
    </CardContent>
  );
}
