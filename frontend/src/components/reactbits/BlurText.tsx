import React, { useEffect, useState } from 'react';

interface BlurTextProps {
  text: string;
  className?: string;
  delayMs?: number;
}

export function BlurText({ text, className = '', delayMs = 45 }: BlurTextProps) {
  const [visible, setVisible] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : true
  );

  useEffect(() => {
    if (visible) return;
    const id = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(id);
  }, [visible]);

  const words = text.split(' ');

  return (
    <span className={className}>
      {words.map((word, idx) => (
        <React.Fragment key={`${word}-${idx}`}>
          <span
            style={{
              display: 'inline-block',
              opacity: visible ? 1 : 0,
              transform: visible ? 'translateY(0)' : 'translateY(10px)',
              filter: visible ? 'blur(0px)' : 'blur(6px)',
              transition: `opacity 420ms cubic-bezier(0.2, 0, 0, 1) ${idx * delayMs}ms, transform 420ms cubic-bezier(0.2, 0, 0, 1) ${idx * delayMs}ms, filter 420ms cubic-bezier(0.2, 0, 0, 1) ${idx * delayMs}ms`,
            }}
          >
            {word}
          </span>
          {idx < words.length - 1 ? ' ' : ''}
        </React.Fragment>
      ))}
    </span>
  );
}
