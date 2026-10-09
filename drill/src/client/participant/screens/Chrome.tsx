import type { ReactNode } from 'react';
import type { RealtimeStatus } from '../../shared/realtime';

/**
 * The sticky header every participant screen sits under, carried over from the
 * prototype: title, role tag, then the group's identity pushed to the right.
 *
 * The resume code lives here (D6). One device per group is a single point of failure, so
 * the code that recovers the group has to be readable at a glance, on whatever screen
 * they happen to be on when the phone dies — but it is not an instruction, so it sits
 * quietly beside the group name rather than announcing itself.
 */
export const Header = ({
  trioName,
  resumeCode,
  connection = 'live',
  children,
}: {
  trioName: string | null;
  resumeCode: string | null;
  connection?: RealtimeStatus;
  /** A second row inside the same sticky block — the drill's timer and coach pills. */
  children?: ReactNode;
}) => (
  <header
    style={{
      position: 'sticky',
      top: 0,
      zIndex: 30,
      background: 'var(--color-accent-100)',
      borderBottom: '1px solid var(--color-accent-200)',
    }}
  >
    {/* app-bar-inner is the 560px band the phone layout is built in; on /drill above
        900px it widens with the columns beneath it, so the countdown does not end up
        floating in the middle of a laptop. Every other screen keeps the 560px. */}
    <div
      className="app-bar-inner"
      style={{
        padding: '10px var(--space-4)',
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--space-2)',
        flexWrap: 'wrap',
      }}
    >
      <span style={{ fontFamily: 'var(--font-heading)', fontSize: '16px' }}>Verification Drill</span>
      <span className="tag tag-accent">Participant</span>
      <span style={{ flex: 1 }} />
      <ConnectionNote connection={connection} />
      {trioName && <span style={{ fontSize: '13px', opacity: 0.75 }}>Group {trioName}</span>}
      {resumeCode && (
        <span
          title="Your resume code. Enter it on another device if this one fails."
          style={{
            fontSize: '12px',
            opacity: 0.7,
            fontFamily: 'var(--font-heading)',
            letterSpacing: '0.08em',
            border: '1px solid var(--color-accent-200)',
            borderRadius: '999px',
            padding: '2px 10px',
          }}
        >
          {resumeCode}
        </span>
      )}
    </div>
    {children}
  </header>
);

/** The 560px phone-first column every screen is laid out in. */
export const Column = ({ children, centred = false }: { children: ReactNode; centred?: boolean }) => (
  <div
    style={{
      maxWidth: '560px',
      width: '100%',
      margin: '0 auto',
      padding: centred ? 'var(--space-6)' : 'var(--space-6) var(--space-4)',
      display: 'flex',
      flexDirection: 'column',
      gap: 'var(--space-4)',
      ...(centred
        ? { flex: 1, alignItems: 'center', justifyContent: 'center', textAlign: 'center' as const }
        : {}),
    }}
  >
    {children}
  </div>
);

export const ErrorNote = ({ children }: { children: ReactNode }) => (
  <p
    role="alert"
    style={{ margin: 0, color: 'var(--color-accent-700)', fontSize: '13px', fontWeight: 600 }}
  >
    {children}
  </p>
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
