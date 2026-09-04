import { useState, type ReactNode } from 'react';
import { COPY_LINK } from '../copy';

/**
 * A URL the presenter has to get off this screen and into something else — a phone, a
 * message to the rest of the team, a browser on another machine.
 *
 * Shared by the handover screen (the console link, shown once) and the lobby (the
 * participant join link, read off a projector). They are the same problem and were
 * briefly the same code twice; a copy button that succeeds silently on one screen and
 * fails silently on the other is exactly the kind of difference nobody notices until
 * the morning.
 *
 * The clipboard API is not assumed. It is absent over plain http, absent in some
 * embedded browsers, and refusable by permission — and in every one of those cases the
 * text is still there to select by hand, which is why it lives in a read-only textarea
 * that selects itself on focus rather than in a <p>. The button is the convenience; the
 * field is the guarantee.
 *
 * `href` adds a third thing: the URL as something to open rather than to send. Only the
 * lobby passes it, and only for whoever is driving the console during a rehearsal —
 * nobody clicks a projector. The copy button is still how the address reaches a room,
 * through a chat message or an email.
 */
export const CopyLink = ({
  url,
  label,
  rows = 3,
  testId,
  href,
  note,
}: {
  url: string;
  label: string;
  rows?: number;
  /** Data attribute for tests and for the screens' own hooks, e.g. 'console-url'. */
  testId: string;
  /**
   * When given, the URL is also rendered as an anchor that opens in a new tab. Always
   * the same string as `url` — they are one value, so the two cannot point apart.
   */
  href?: string;
  /** A quiet line under the controls, for whatever the caller has to say about this URL. */
  note?: ReactNode;
}) => {
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');

  const copy = (): void => {
    const clipboard = globalThis.navigator?.clipboard;
    if (!clipboard) return setCopied('failed');
    clipboard.writeText(url).then(
      () => setCopied('done'),
      () => setCopied('failed'),
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', width: '100%' }}>
      <div style={{ fontSize: '12.5px', letterSpacing: '0.06em', textTransform: 'uppercase', opacity: 0.6 }}>
        {label}
      </div>
      {/* A textarea, not a <p>: it selects with one gesture on a laptop trackpad, and it
          wraps a long URL without the row scrolling sideways. Read-only, because there
          is nothing here anyone should be editing. */}
      <textarea
        {...{ [`data-${testId}`]: '' }}
        readOnly
        rows={rows}
        value={url}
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
      <div style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-secondary" onClick={copy}>
          {copied === 'done' ? COPY_LINK.copied : COPY_LINK.copy}
        </button>

        {href !== undefined && (
          // rel="noopener noreferrer" because target="_blank" otherwise hands the opened
          // page a window.opener back into the console.
          <a
            {...{ [`data-${testId}-link`]: '' }}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: '12.5px',
              wordBreak: 'break-all',
            }}
          >
            {href}
          </a>
        )}

        {copied === 'failed' && (
          <span style={{ fontSize: '12.5px', opacity: 0.75 }}>{COPY_LINK.copyFailed}</span>
        )}
      </div>
      {note}
    </div>
  );
};
