import { useEffect, useState } from 'react';
import { formatRemaining, isUrgent } from '../../lib/drill';

/**
 * The countdown and the coach budget, in the sticky header beneath the trio's name.
 *
 * Neither number is the device's to invent. The clock is a view of the server's end time
 * recomputed every tick (G5, D11), so a sleeping phone wakes correct; the budget is
 * whatever the server last said (G4, D12), never decremented optimistically.
 */
export const StatusRow = ({
  startedAt,
  endsAt,
  coachRemaining,
}: {
  startedAt: number | null;
  endsAt: number | null;
  coachRemaining: number | null;
}) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    // Ticks the render, not the clock: every frame re-derives from endsAt.
    const handle = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(handle);
  }, []);

  const urgent = isUrgent(startedAt, endsAt, now);

  return (
    <div
      style={{
        maxWidth: '560px',
        margin: '0 auto',
        padding: '0 var(--space-4) 10px',
        display: 'flex',
        gap: 'var(--space-2)',
        alignItems: 'stretch',
      }}
    >
      <div
        data-urgent={urgent ? 'true' : 'false'}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          borderRadius: '999px',
          padding: '6px 14px',
          transition: 'background 0.3s',
          background: urgent ? 'var(--color-accent-600)' : 'var(--color-neutral-800)',
          color: 'var(--color-neutral-100)',
          ...(urgent ? { animation: 'vd-pulse 1s ease-in-out infinite' } : {}),
        }}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
        <span style={{ fontFamily: 'var(--font-heading)', fontSize: '20px' }}>
          {formatRemaining(endsAt, now)}
        </span>
        <span style={{ fontSize: '11px', opacity: 0.8 }}>left</span>
      </div>

      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '6px',
          background: 'var(--color-accent-2-200)',
          borderRadius: '999px',
          padding: '6px 12px',
        }}
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
        </svg>
        <span style={{ fontSize: '13px', fontWeight: 600 }}>
          Coach messages left:{' '}
          <span style={{ fontFamily: 'var(--font-heading)', fontSize: '17px' }}>
            {coachRemaining ?? '—'}
          </span>
        </span>
      </div>
    </div>
  );
};
