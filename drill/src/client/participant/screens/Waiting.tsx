import { Column } from './Chrome';

/**
 * /waiting — the lobby, as the prototype has it, minus its "(Demo: the round starts by
 * itself in a moment.)" line. Nothing here advances on a timer: the screen changes when
 * the session's phase changes, which the guard notices on the next poll.
 *
 * The prototype also named the trio's business case here. Scenarios are dealt at start
 * now (§11), so there is nothing to name yet — and naming it early would tell a trio
 * which memo it is getting before the round begins.
 */
export const Waiting = ({ trioName }: { trioName: string }) => (
  <Column centred>
    <div
      style={{
        width: '14px',
        height: '14px',
        borderRadius: '999px',
        background: 'var(--color-accent)',
        animation: 'vd-pulse 1.4s ease-in-out infinite',
      }}
    />
    <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '26px', margin: 0 }}>
      Waiting for the presenter to start
    </h2>
    <p style={{ margin: 0, opacity: 0.72 }}>
      You're in as <strong>Trio {trioName}</strong>.
    </p>
  </Column>
);
