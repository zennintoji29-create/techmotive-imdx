import React, { useEffect, useRef, useState } from 'react';

interface AnimatedContentProps {
  children: React.ReactNode;
  delayMs?: number;
  distance?: number;
  className?: string;
  style?: React.CSSProperties;
}

export function AnimatedContent({
  children,
  delayMs = 0,
  distance = 16,
  className,
  style,
}: AnimatedContentProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : true
  );

  useEffect(() => {
    if (shown) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [shown]);

  return (
    <div
      ref={ref}
      className={className}
      style={{
        opacity: shown ? 1 : 0,
        transform: shown ? 'translateY(0)' : `translateY(${distance}px)`,
        transition: `opacity 420ms cubic-bezier(0.2, 0, 0, 1) ${delayMs}ms, transform 420ms cubic-bezier(0.2, 0, 0, 1) ${delayMs}ms`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}
