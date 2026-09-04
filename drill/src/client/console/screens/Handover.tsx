import { useState } from 'react';
import { Column } from './Chrome';
import { CopyLink } from './CopyLink';
import { HANDOVER } from '../copy';

/**
 * The screen between creating a session and running it.
 *
 * §10.1 returns the presenter key once and cannot return it again. Dropping straight
 * into the lobby would leave that key in an address bar nobody had reason to look at,
 * and a tab closed between setup and the seminar would make the session unstartable and
 * unreleasable with a room already sitting in it.
 *
 * So: the whole link, selectable and copyable, the fact that it is unrecoverable said
 * plainly, and a checkbox — not a countdown, not a "continue" that anyone can press
 * past without reading. The one thing this screen must not do is advance by itself.
 *
 * The link is also written to the address bar by the caller as soon as the session
 * exists, before this screen renders. That is not a way around the confirmation — the
 * lobby still waits for the press — it is insurance against the reload that would
 * otherwise destroy the only copy of the key while this very screen was explaining how
 * important it is.
 */
export const Handover = ({
  consoleUrl,
  joinCode,
  onContinue,
}: {
  consoleUrl: string;
  joinCode: string;
  onContinue: () => void;
}) => {
  const [confirmed, setConfirmed] = useState(false);

  return (
    <Column>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '30px', margin: 0 }}>{HANDOVER.heading}</h2>
        <p style={{ margin: 0, maxWidth: '62ch', lineHeight: 1.55 }}>{HANDOVER.lead}</p>
        <p style={{ margin: 0, maxWidth: '62ch', lineHeight: 1.55, opacity: 0.78 }}>{HANDOVER.where}</p>
      </div>

      <div
        className="card"
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}
      >
        <CopyLink url={consoleUrl} label={HANDOVER.urlLabel} testId="console-url" />
        <div style={{ fontSize: '13px', opacity: 0.72 }}>
          {HANDOVER.joinCodeLabel}: <strong>{joinCode}</strong>
        </div>
      </div>

      <label style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'flex-start', maxWidth: '62ch' }}>
        <input
          type="checkbox"
          data-handover-confirm
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
          style={{ marginTop: '3px' }}
        />
        <span>{HANDOVER.confirmLabel}</span>
      </label>

      <button
        type="button"
        className="btn btn-primary"
        style={{ fontSize: '17px', padding: '14px', maxWidth: '480px' }}
        disabled={!confirmed}
        onClick={onContinue}
      >
        {HANDOVER.continue}
      </button>
    </Column>
  );
};
