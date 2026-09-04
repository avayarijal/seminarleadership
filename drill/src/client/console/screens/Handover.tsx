import { useState } from 'react';
import { Column } from './Chrome';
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
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');

  const copy = (): void => {
    const clipboard = globalThis.navigator?.clipboard;
    if (!clipboard) return setCopied('failed');
    clipboard.writeText(consoleUrl).then(
      () => setCopied('done'),
      () => setCopied('failed'),
    );
  };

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
        <div style={{ fontSize: '12.5px', letterSpacing: '0.06em', textTransform: 'uppercase', opacity: 0.6 }}>
          {HANDOVER.urlLabel}
        </div>
        {/* A textarea, not a <p>: it selects with one gesture on a laptop trackpad, and
            it wraps a 60-character key without the row scrolling sideways. Read-only,
            because there is nothing here anyone should be editing. */}
        <textarea
          data-console-url
          readOnly
          rows={3}
          value={consoleUrl}
          onFocus={(event) => event.currentTarget.select()}
          style={{
            width: '100%',
            resize: 'none',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: '14px',
            lineHeight: 1.5,
            padding: 'var(--space-2)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-accent-2-300)',
            background: 'var(--color-neutral-100)',
            color: 'inherit',
            wordBreak: 'break-all',
          }}
        />
        <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={copy}>
            {copied === 'done' ? HANDOVER.copied : HANDOVER.copy}
          </button>
          {copied === 'failed' && (
            <span style={{ fontSize: '12.5px', opacity: 0.75 }}>{HANDOVER.copyFailed}</span>
          )}
        </div>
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
