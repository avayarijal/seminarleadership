import type { ReactNode } from 'react';
import type { RealtimeStatus } from '../../shared/realtime';
import { CHROME } from '../copy';

/**
 * The console's shell.
 *
 * Dark sage (accent-2-800), as the prototype has it, and deliberately so: sage is the
 * system's voice and the room's, terracotta is the group's own stake (TOKENS.md). This
 * screen is projected in front of the participants whose work it describes, and it must
 * never read as one of their screens.
 */
export const Header = ({ connection = 'live' }: { connection?: RealtimeStatus } = {}) => (
  <header
    style={{
      position: 'sticky',
      top: 0,
      zIndex: 30,
      background: 'var(--color-accent-2-800)',
      color: 'var(--color-neutral-100)',
    }}
  >
    <div
      style={{
        maxWidth: '860px',
        margin: '0 auto',
        padding: '12px var(--space-4)',
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--space-3)',
      }}
    >
      <span style={{ fontFamily: 'var(--font-heading)', fontSize: '16px' }}>{CHROME.productName}</span>
      <span
        style={{
          fontSize: '11px',
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          border: '1px solid var(--color-accent-2-400)',
          borderRadius: '999px',
          padding: '3px 10px',
        }}
      >
        {CHROME.roleBadge}
      </span>
      <span style={{ flex: 1 }} />
      <ConnectionNote connection={connection} />
    </div>
  </header>
);

export const Column = ({ children, centred = false }: { children: ReactNode; centred?: boolean }) => (
  <div
    style={{
      maxWidth: '860px',
      width: '100%',
      margin: '0 auto',
      padding: 'var(--space-6) var(--space-4)',
      display: 'flex',
      flexDirection: 'column',
      gap: 'var(--space-6)',
      ...(centred ? { flex: 1, alignItems: 'center', justifyContent: 'center', textAlign: 'center' as const } : {}),
    }}
  >
    {children}
  </div>
);

export const Refusal = ({ children }: { children: ReactNode }) => (
  <Column centred>
    <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '30px', margin: 0 }}>{CHROME.unavailableHeading}</h2>
    <p style={{ margin: 0, opacity: 0.72, maxWidth: '44ch' }}>{children}</p>
  </Column>
);

/**
 * A quiet word when the connection is not live.
 *
 * Visible, because a device that is silently out of date in a timed exercise is worse
 * than one that says so — but small, because it is not the group's problem to solve and
 * the drill keeps running on the fallback either way.
 */
export const ConnectionNote = ({ connection }: { connection: RealtimeStatus }) => {
  if (connection === 'live' || connection === 'connecting') return null;
  return (
    <span
      data-connection={connection}
      title="Still working — the screen may take a moment to catch up."
      style={{ fontSize: '11px', opacity: 0.6, display: 'inline-flex', alignItems: 'center', gap: '5px' }}
    >
      <span
        style={{
          width: '7px',
          height: '7px',
          borderRadius: '999px',
          background: 'currentColor',
          animation: 'vd-pulse 1.4s ease-in-out infinite',
        }}
      />
      Reconnecting
    </span>
  );
};
