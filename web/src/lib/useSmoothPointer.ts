'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Smoothed pointer tracking. The returned position trails the real cursor by
 * lerping toward it each frame (premium-motion-web §5) so cursor-driven effects
 * feel weighted instead of snapping. Stays off-screen until the first move.
 */
export function useSmoothPointer(lerp = 0.1) {
  const raw = useRef({ x: -9999, y: -9999 });
  const smooth = useRef({ x: -9999, y: -9999 });
  const rafRef = useRef<number | undefined>(undefined);
  const [pos, setPos] = useState({ x: -9999, y: -9999 });
  const [active, setActive] = useState(false);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      raw.current = { x: e.clientX, y: e.clientY };
      if (!active) setActive(true);
    };
    window.addEventListener('mousemove', onMove);

    const loop = () => {
      smooth.current.x += (raw.current.x - smooth.current.x) * lerp;
      smooth.current.y += (raw.current.y - smooth.current.y) * lerp;
      setPos({ x: smooth.current.x, y: smooth.current.y });
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      window.removeEventListener('mousemove', onMove);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [lerp, active]);

  return { pos, active };
}
