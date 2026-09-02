import { useState } from 'react';
import { ApiError, type Api } from '../../lib/api';

export interface CoachTurn {
  who: 'trio' | 'coach' | 'system';
  text: string;
}

/**
 * The coach panel.
 *
 * Phase 8 wires the model; until then POST /trios/:id/coach answers 501 and this panel
 * says so in plain words. It does not invent a reply — a scripted answer here would be
 * the one thing in the app pretending to be the thing the seminar is about.
 *
 * The budget is never decremented locally (G4, G6, D12). A failed call costs nothing,
 * and the number in the header only moves when the server says it has.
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
      const message =
        caught instanceof ApiError && caught.code === 'not_implemented'
          ? "The coach isn't connected yet — Phase 8 builds it. Your message wasn't sent, and it hasn't cost you anything."
          : "The coach didn't answer that one — it hasn't cost you a message. Try again.";
      setTurns((previous) => [...previous, { who: 'system', text: message }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
        <div className="card-title" style={{ margin: 0 }}>
          Coach
        </div>
      </div>

      <div style={{ maxHeight: '230px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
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
