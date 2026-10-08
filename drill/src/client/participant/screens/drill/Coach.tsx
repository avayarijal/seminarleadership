import { useEffect, useState } from 'react';
import { ApiError, type Api } from '../../lib/api';

export interface CoachTurn {
  who: 'trio' | 'coach' | 'system';
  text: string;
}

/**
 * The coach panel (§13).
 *
 * The budget is never decremented locally (G4, G6, D12). A failed call costs nothing,
 * and the number in the header only moves when the server says it has — which is also
 * why the input is disabled while a call is in flight: a double-tap silently spending
 * two of four messages is the one bug that would visibly break the activity.
 */
export const Coach = ({
  api,
  trioId,
  coachRemaining,
  frozen,
  onBudgetChanged,
}: {
  api: Api;
  trioId: string;
  coachRemaining: number | null;
  frozen: boolean;
  onBudgetChanged: () => void;
}) => {
  const [turns, setTurns] = useState<CoachTurn[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);

  // The transcript belongs to the round, not the page: a reload or a resume on another
  // device must show the conversation the group has already had.
  useEffect(() => {
    let cancelled = false;
    api
      .coachTranscript(trioId)
      .then(({ messages }) => {
        if (cancelled) return;
        setTurns(
          messages.map((message) => ({
            who: message.role,
            text: message.failed ? `${message.body}  (no answer — this one was free)` : message.body,
          })),
        );
      })
      .catch(() => {
        // A transcript that will not load is not worth blocking the round for.
      });
    return () => {
      cancelled = true;
    };
  }, [api, trioId]);

  const spent = coachRemaining !== null && coachRemaining <= 0;
  const disabled = frozen || spent || busy;

  const send = async (): Promise<void> => {
    const body = input.trim();
    if (!body || disabled) return;

    setTurns((previous) => [...previous, { who: 'trio', text: body }]);
    setInput('');
    setBusy(true);
    try {
      const reply = await api.coach(trioId, body);
      setTurns((previous) => [...previous, { who: 'coach', text: reply.reply }]);
      onBudgetChanged();
    } catch (caught) {
      // §13.4, verbatim. The second sentence appears only after three failures in a row,
      // counted by the server, because by then the honest advice is to carry on without
      // it rather than to keep trying.
      let message = "The coach didn't answer that one — it hasn't cost you a message. Try again.";
      if (caught instanceof ApiError && (caught.consecutiveFailures ?? 0) >= 3) {
        message += ' If it keeps failing, carry on without it — the checking is yours either way.';
      }
      if (caught instanceof ApiError && caught.code === 'coach_budget_spent') {
        message = "You're out of coach messages for this round.";
      }
      setTurns((previous) => [...previous, { who: 'system', text: message }]);
      onBudgetChanged();
    } finally {
      setBusy(false);
    }
  };

  // coach-panel and coach-transcript carry the layout rather than inline styles, so the
  // wide rail can give the transcript the column's slack and pin the composer at its
  // foot. Narrow keeps the 230px transcript this panel has always had.
  return (
    <div className="card coach-panel">
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
        <div className="card-title" style={{ margin: 0 }}>
          Coach
        </div>
      </div>

      <div className="coach-transcript">
        <div
          style={{
            alignSelf: 'flex-start',
            background: 'var(--color-neutral-200)',
            borderRadius: '16px 16px 16px 4px',
            padding: '8px 12px',
            maxWidth: '88%',
            fontSize: '13.5px',
          }}
        >
          I can help you work out how to check something. I won't check it for you.
          {coachRemaining !== null && ` ${coachRemaining} messages for the round — spend them well.`}
        </div>

        {turns.map((turn, index) => (
          <div
            key={index}
            data-who={turn.who}
            style={
              turn.who === 'trio'
                ? {
                    alignSelf: 'flex-end',
                    background: 'var(--color-accent-200)',
                    borderRadius: '16px 16px 4px 16px',
                    padding: '8px 12px',
                    maxWidth: '88%',
                    fontSize: '13.5px',
                  }
                : turn.who === 'coach'
                  ? {
                      alignSelf: 'flex-start',
                      background: 'var(--color-neutral-200)',
                      borderRadius: '16px 16px 16px 4px',
                      padding: '8px 12px',
                      maxWidth: '88%',
                      fontSize: '13.5px',
                    }
                  : {
                      alignSelf: 'stretch',
                      background: 'var(--color-accent-2-100)',
                      color: 'var(--color-accent-2-800)',
                      borderRadius: 'var(--radius-sm)',
                      padding: '8px 12px',
                      fontSize: '13px',
                    }
            }
          >
            {turn.text}
          </div>
        ))}
      </div>

      {spent && (
        <div
          style={{
            fontSize: '13px',
            background: 'var(--color-accent-2-100)',
            color: 'var(--color-accent-2-800)',
            borderRadius: 'var(--radius-sm)',
            padding: '8px 12px',
          }}
        >
          Coach budget spent — you're on your own, which is rather the point.
        </div>
      )}

      <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
        <input
          className="input"
          style={{ flex: 1 }}
          placeholder="Ask about method, not answers"
          value={input}
          disabled={disabled}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void send();
          }}
        />
        <button
          type="button"
          className="btn btn-primary btn-icon"
          aria-label="Send"
          disabled={disabled}
          onClick={() => void send()}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M14.5 9.5 22 2" />
            <path d="M22 2 15 22a0.5 0.5 0 0 1-1 0l-2.5-8.5L3 11a0.5 0.5 0 0 1 0-1z" />
          </svg>
        </button>
      </div>
    </div>
  );
};
