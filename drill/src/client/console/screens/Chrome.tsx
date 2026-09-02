import type { ReactNode } from 'react';
import { CHROME } from '../copy';

/**
 * The console's shell.
 *
 * Dark sage (accent-2-800), as the prototype has it, and deliberately so: sage is the
 * system's voice and the room's, terracotta is the trio's own stake (TOKENS.md). This
 * screen is projected in front of the participants whose work it describes, and it must
 * never read as one of their screens.
 */
export const Header = () => (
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
