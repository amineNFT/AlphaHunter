'use client';

import { useRef } from 'react';

/**
 * Magnetic wrapper (premium-motion-web §7): leans toward the cursor on hover,
 * springs back on leave. Tracks 1:1 on move; transition handles the release.
 */
export default function Magnetic({
  children,
  strength = 0.3,
}: {
  children: React.ReactNode;
  strength?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  function onMove(e: React.MouseEvent) {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - (r.left + r.width / 2)) * strength;
    const y = (e.clientY - (r.top + r.height / 2)) * strength;
    el.style.transform = `translate(${x}px, ${y}px)`;
  }

  function reset() {
    if (ref.current) ref.current.style.transform = 'translate(0, 0)';
  }

  return (
    <span ref={ref} className="magnetic" onMouseMove={onMove} onMouseLeave={reset}>
      {children}
    </span>
  );
}
