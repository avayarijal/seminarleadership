import { useEffect, useState } from 'react';
import type { PresenterState } from '../lib/api';
import { Column } from './Chrome';
import { LOBBY } from '../copy';
import { REHEARSAL, SEMINAR, type RoundPreset } from '../lib/presets';
import { isLocalOrigin, participantJoinUrl } from '../lib/entry';
import { JoinQr } from './JoinQr';
import { CopyLink } from './CopyLink';

/**
 * /console/lobby — the screen the room looks at before anything starts.
 *
 * The join code is the most important thing on it. A QR code fails for at least one
 * phone in any room of thirty, and the code is that phone's only way in, so it is set at
 * projection size rather than tucked into a corner.
 *
 * The QR sits beside it, not instead of it, and encodes the same origin this console is
 * being served from — so it is correct on a laptop at localhost and on the deployed
 * Worker without anything to configure.
 *
 * Three ways in, and they fail differently: the code survives a washed-out projector but
 * not a mishearing, the QR survives a mishearing but not a camera that will not focus,
 * and the link survives both but has to be sent rather than seen. All three are built
 * from the same joinUrl, so none of them can be right while another is wrong.
 *
 * Because the origin is the browser's own, a console opened at localhost hands out
 * localhost — correct for that machine and useless to a room. DEPLOY.md's morning check
 * says to open the deployed URL for this reason.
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

  // The browser's own origin, so nothing here has to know the workers.dev subdomain —
  // and the reason the warning below exists, since that origin can be localhost.
  const origin = globalThis.location?.origin ?? '';
  const joinUrl = participantJoinUrl(origin, state.joinCode);
  const local = isLocalOrigin(origin);

  /** Both lengths in one PATCH; the fields follow from the response. */
  const applyPreset = (preset: RoundPreset): void => {
    setOne(String(preset.round1Seconds));
    setTwo(String(preset.round2Seconds));
    onDurationsChange({ round1Seconds: preset.round1Seconds, round2Seconds: preset.round2Seconds });
  };

  return (
    <Column>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '30px', margin: 0 }}>{LOBBY.heading}</h2>
        <p style={{ margin: 0, opacity: 0.72 }}>{LOBBY.subheading}</p>
      </div>

      <div
        style={{
          background: 'var(--color-accent-2-100)',
          border: '1px solid var(--color-accent-2-300)',
          borderRadius: 'var(--radius-lg)',
          padding: 'var(--space-6)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 'var(--space-6)',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 'var(--space-2)',
            minWidth: '260px',
            flex: 1,
          }}
        >
          <div style={{ fontSize: '13px', letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.7 }}>
            {LOBBY.joinCodeLabel}
          </div>
          <div
            data-join-code
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'clamp(56px, 10vw, 108px)',
              lineHeight: 1,
              letterSpacing: '0.12em',
            }}
          >
            {state.joinCode}
          </div>
          <div style={{ fontSize: '14px', opacity: 0.7, textAlign: 'center' }}>{LOBBY.joinCodeHelp}</div>
        </div>

        {/* Sized for the back of a lecture room: the code has to survive a projector and
            a phone held at arm's length, so it is given its own quarter of the panel
            rather than a corner of it. */}
        <div style={{ padding: 'var(--space-2)', background: '#ffffff', borderRadius: 'var(--radius-md)' }}>
          <JoinQr url={joinUrl} label={LOBBY.qrAlt} size={240} />
        </div>

        {/* The third way in, on the same row as the other two because it is an equal of
            them and not a footnote. The QR needs a camera that will focus on a projected
            image; the code needs five characters heard correctly from the back of a
            room. Neither is reliable for everyone, and this is the one a presenter can
            paste into the class chat or read out a word at a time. It encodes exactly
            what the QR encodes — the same joinUrl, so the two cannot disagree. */}
        <div style={{ flexBasis: '100%', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <CopyLink
            url={joinUrl}
            label={LOBBY.joinLinkLabel}
            rows={2}
            testId="join-url"
            // Openable, for whoever is driving the console at a rehearsal. One value
            // feeds the field, the anchor and the QR, so the three cannot disagree.
            href={joinUrl}
            note={
              local ? (
                <div
                  data-local-origin-warning
                  style={{
                    fontSize: '12.5px',
                    lineHeight: 1.5,
                    background: 'var(--color-accent-100)',
                    border: '1px solid var(--color-accent-300)',
                    color: 'var(--color-accent-800)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '8px 12px',
                  }}
                >
                  {LOBBY.localOriginWarning}
                </div>
              ) : null
            }
          />
          <div style={{ fontSize: '12.5px', opacity: 0.65 }}>{LOBBY.joinLinkHelp}</div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--space-2)' }}>
        <span style={{ fontFamily: 'var(--font-heading)', fontSize: '64px', lineHeight: 1 }}>
          {state.expectedTrioCount}
        </span>
        <span style={{ fontSize: '18px', opacity: 0.72 }}>{LOBBY.triosIn}</span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
        {state.trioNames.map((name) => (
          <span key={name} className="tag tag-accent-2" style={{ fontSize: '13.5px' }}>
            {name}
          </span>
        ))}
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', maxWidth: '420px' }}>
        <div style={{ fontWeight: 600, fontSize: '14px' }}>{LOBBY.roundLengthHeading}</div>

        {/* One press for a rehearsal clock, as the prototype's demo/real toggle gave.
            Presets only fill the fields below, which stay the source of truth. */}
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '12.5px', opacity: 0.6 }}>{LOBBY.presetsLabel}</span>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '4px 12px', fontSize: '12.5px' }}
            disabled={busy}
            onClick={() => applyPreset(REHEARSAL)}
          >
            {LOBBY.rehearsalPreset}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '4px 12px', fontSize: '12.5px' }}
            disabled={busy}
            onClick={() => applyPreset(SEMINAR)}
          >
            {LOBBY.seminarPreset}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 'var(--space-3)' }}>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="vd-r1">{LOBBY.round1Label}</label>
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
            <label htmlFor="vd-r2">{LOBBY.round2Label}</label>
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
          {LOBBY.roundLengthNote}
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
        {LOBBY.start}
      </button>
      {noTrios && (
        <p style={{ margin: 0, fontSize: '12.5px', opacity: 0.6 }}>{LOBBY.waitingForFirstTrio}</p>
      )}
    </Column>
  );
};
