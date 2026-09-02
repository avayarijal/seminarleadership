import { useEffect, useState } from 'react';
import type { PresenterState } from '../lib/api';
import { Column } from './Chrome';

/**
 * /console/lobby — the screen the room looks at before anything starts.
 *
 * The join code is the most important thing on it. A QR code fails for at least one
 * phone in any room of thirty, and the code is that phone's only way in, so it is set at
 * projection size rather than tucked into a corner.
 */
export const Lobby = ({
  state,
  round1Seconds,
  round2Seconds,
  busy,
  error,
  onDurationsChange,
  onStart,
}: {
  state: PresenterState;
  round1Seconds: number | null;
  round2Seconds: number | null;
  busy: boolean;
  error: string | null;
  onDurationsChange: (input: { round1Seconds?: number; round2Seconds?: number }) => void;
  onStart: () => void;
}) => {
  const [one, setOne] = useState(String(round1Seconds ?? ''));
  const [two, setTwo] = useState(String(round2Seconds ?? ''));

  useEffect(() => {
    if (round1Seconds !== null) setOne(String(round1Seconds));
    if (round2Seconds !== null) setTwo(String(round2Seconds));
  }, [round1Seconds, round2Seconds]);

  const noTrios = state.expectedTrioCount === 0;

  return (
    <Column>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '30px', margin: 0 }}>Lobby</h2>
        <p style={{ margin: 0, opacity: 0.72 }}>Trios join from their own device. Start when the room is in.</p>
      </div>

      <div
        style={{
          background: 'var(--color-accent-2-100)',
          border: '1px solid var(--color-accent-2-300)',
          borderRadius: 'var(--radius-lg)',
          padding: 'var(--space-6)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 'var(--space-2)',
        }}
      >
        <div style={{ fontSize: '13px', letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.7 }}>
          Join code
        </div>
        <div
          data-join-code
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'clamp(56px, 12vw, 120px)',
            lineHeight: 1,
            letterSpacing: '0.12em',
          }}
        >
          {state.joinCode}
        </div>
        <div style={{ fontSize: '14px', opacity: 0.7 }}>Scan the QR code, or type this on the join screen.</div>
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--space-2)' }}>
        <span style={{ fontFamily: 'var(--font-heading)', fontSize: '64px', lineHeight: 1 }}>
          {state.expectedTrioCount}
        </span>
        <span style={{ fontSize: '18px', opacity: 0.72 }}>trios in</span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
        {state.trioNames.map((name) => (
          <span key={name} className="tag tag-accent-2" style={{ fontSize: '13.5px' }}>
            {name}
          </span>
        ))}
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', maxWidth: '420px' }}>
        <div style={{ fontWeight: 600, fontSize: '14px' }}>Round length</div>
        <div style={{ display: 'flex', gap: 'var(--space-3)' }}>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="vd-r1">Round 1 (seconds)</label>
            <input
              className="input"
              id="vd-r1"
              inputMode="numeric"
              value={one}
              onChange={(event) => setOne(event.target.value)}
              onBlur={() => {
                const parsed = Number(one);
                if (Number.isInteger(parsed) && parsed > 0 && parsed !== round1Seconds) {
                  onDurationsChange({ round1Seconds: parsed });
                }
              }}
            />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="vd-r2">Round 2 (seconds)</label>
            <input
              className="input"
              id="vd-r2"
              inputMode="numeric"
              value={two}
              onChange={(event) => setTwo(event.target.value)}
              onBlur={() => {
                const parsed = Number(two);
                if (Number.isInteger(parsed) && parsed > 0 && parsed !== round2Seconds) {
                  onDurationsChange({ round2Seconds: parsed });
                }
              }}
            />
          </div>
        </div>
        <p style={{ margin: 0, fontSize: '12.5px', opacity: 0.6 }}>
          Editable in the lobby only. Once a round starts, the clock is fixed.
        </p>
      </div>

      {error && (
        <p role="alert" style={{ margin: 0, color: 'var(--color-accent-700)', fontWeight: 600 }}>
          {error}
        </p>
      )}

      <button
        type="button"
        className="btn btn-primary btn-block"
        style={{ fontSize: '17px', padding: '14px' }}
        disabled={busy || noTrios}
        onClick={onStart}
      >
        Start round
      </button>
      {noTrios && (
        <p style={{ margin: 0, fontSize: '12.5px', opacity: 0.6 }}>Waiting for the first trio to join.</p>
      )}
    </Column>
  );
};
