import React from 'react';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        flexWrap: 'wrap',
        gap: '0.75rem',
        marginBottom: '1rem',
      }}
    >
      <div>
        <h1 style={{ margin: 0, fontSize: '1.45rem', letterSpacing: '-0.015em', color: 'var(--color-primary)' }}>
          {title}
        </h1>
        {subtitle && (
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.9rem', color: 'var(--color-muted-fg)' }}>
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>{actions}</div>}
    </div>
  );
}
