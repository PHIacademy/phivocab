'use client';

export function StreakStrip({ counts, maxStreak, title, unitLabel }) {
  const total = counts.reduce((sum, n) => sum + n, 0);

  return (
    <div className="pv-card" style={{ padding: '8px 8px 6px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: 11.5,
          color: 'var(--muted)',
          margin: '0 4px 4px',
        }}
      >
        <span>{title}</span>
        <span>{total} {unitLabel}</span>
      </div>
      <div style={{ display: 'flex', gap: 2 }}>
        {counts.map((count, i) => {
          const isMasteredCol = i === maxStreak;
          return (
            <div
              key={i}
              style={{
                flex: 1,
                textAlign: 'center',
                padding: '5px 0',
                borderRadius: 4,
                background: isMasteredCol ? 'var(--gs)' : 'transparent',
              }}
            >
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 500,
                  color: isMasteredCol ? 'var(--gt)' : 'var(--ink)',
                }}
              >
                {count}
              </div>
              <div
                style={{
                  height: 10,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: 2,
                }}
              >
                {i === 0 ? (
                  <span style={{ fontSize: 10, color: 'var(--muted)' }}>new</span>
                ) : (
                  <span style={{ display: 'inline-flex', gap: 2 }}>
                    {Array.from({ length: i }, (_, idx) => (
                      <span
                        key={idx}
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 1,
                          background: 'var(--good)',
                        }}
                      />
                    ))}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
