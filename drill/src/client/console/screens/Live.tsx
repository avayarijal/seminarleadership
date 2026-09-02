import { useEffect, useState } from 'react';
import type { PresenterState } from '../lib/api';
import { allTriosIn, formatRemaining, isUrgent } from '../lib/entry';
import { Column } from './Chrome';

/**
 * /console/live — one screen for the running round, the all-submitted state, and the
 * moment after release.
 *
 * Deliberately one screen (§12): the projected view must never swap while trios are
 * working. Controls appear within it as they become available rather than the screen
 * changing underneath the room.
 */
export const Live = ({
  state,
  busy,
  error,
  onRelease,
  onNextRound,
}: {
  state: PresenterState;
  busy: boolean;
  error: string | null;
  onRelease: () => void;
  onNextRound: () => void;
}) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    // Ticks the render, not the clock: every frame re-derives from endsAt (G5, D11).
    const handle = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(handle);
  }, []);

  const urgent = isUrgent(state.startedAt, state.endsAt, now);
  const everyoneIn = allTriosIn(state.submittedCount, state.expectedTrioCount);
  const released = state.phase === 'released';
  const proportion =
    state.expectedTrioCount > 0 ? Math.min(1, state.submittedCount / state.expectedTrioCount) : 0;

  return (
    <Column centred>
      <span className="tag tag-neutral">Projection-safe — no answers on this screen</span>

      {!everyoneIn && (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space-2)' }}>
            <div
              data-urgent={urgent ? 'true' : 'false'}
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: '92px',
                lineHeight: 1,
                color: urgent ? 'var(--color-accent-600)' : 'var(--color-text)',
                ...(urgent ? { animation: 'vd-pulse 1s ease-in-out infinite' } : {}),
              }}
            >
              {formatRemaining(state.endsAt, now)}
            </div>
            <span style={{ fontSize: '13px', opacity: 0.6 }}>Round {state.round}</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space-2)' }}>
            <div style={{ fontSize: '20px' }}>
              <strong style={{ fontFamily: 'var(--font-heading)', fontSize: '30px' }}>
                {state.submittedCount}
              </strong>{' '}
              of {state.expectedTrioCount} submitted
            </div>
            <div
              style={{
                width: '280px',
                height: '12px',
                borderRadius: '999px',
                background: 'var(--color-neutral-200)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${proportion * 100}%`,
                  background: 'var(--color-accent-2-500)',
                  borderRadius: '999px',
                  transition: 'width 0.8s ease',
                }}
              />
            </div>
          </div>

          <p style={{ margin: 0, fontSize: '13px', opacity: 0.55, maxWidth: '40ch' }}>
            Reports are held until every trio is in, then released from this console.
          </p>
        </>
      )}

      {everyoneIn && !released && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space-4)' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '34px', margin: 0 }}>
            All {state.expectedTrioCount} {state.expectedTrioCount === 1 ? 'trio is' : 'trios are'} in.
          </h2>
          <p style={{ margin: 0, opacity: 0.72 }}>
            Audit reports are ready and held. Release them to every trio at once.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            style={{ fontSize: '18px', padding: '16px 34px' }}
            disabled={busy}
            onClick={onRelease}
          >
            Release reports
          </button>
        </div>
      )}

      {released && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space-4)' }}>
          <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '34px', margin: 0 }}>
            Round {state.round} reports released.
          </h2>
          {state.round === 1 ? (
            <>
              <p style={{ margin: 0, opacity: 0.72, maxWidth: '44ch' }}>
                Every trio is reading its own report. Start round 2 when the debrief is done.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                style={{ fontSize: '18px', padding: '16px 34px' }}
                disabled={busy}
                onClick={onNextRound}
              >
                Start round 2
              </button>
            </>
          ) : (
            // §9: a session is finished when it is released with round 2.
            <p style={{ margin: 0, opacity: 0.72, maxWidth: '44ch' }}>
              That is the session. Both rounds are released and every trio has its reports.
            </p>
          )}
        </div>
      )}

      {error && (
        <p role="alert" style={{ margin: 0, color: 'var(--color-accent-700)', fontWeight: 600 }}>
          {error}
        </p>
      )}
    </Column>
  );
};
