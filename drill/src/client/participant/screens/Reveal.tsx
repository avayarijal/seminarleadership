import { useEffect, useState } from 'react';
import { ApiError, type Api, type Reveal as RevealData, type RevealClaim, type TrioState } from '../lib/api';
import { Column, ErrorNote } from './Chrome';

/**
 * /reveal — the memo with its planted errors marked, the same memo written honestly, and
 * one sentence naming what changed.
 *
 * Colour carries the argument here (TOKENS.md): terracotta marks a claim that did not
 * survive checking, sage marks the one that did. That is the only screen where the two
 * meet, and it is the pedagogical point — the trap is sage because it is correct, and a
 * group that flagged it learns that suspicion without verification is its own failure.
 */
const claimsAt = (claims: RevealClaim[], para: number, sentence: number): RevealClaim[] =>
  claims.filter((claim) => claim.memoSpan.para === para && claim.memoSpan.sentence === sentence);

export const Reveal = ({
  api,
  state,
  onBack,
}: {
  api: Api;
  state: TrioState;
  onBack: () => void;
}) => {
  const [reveal, setReveal] = useState<RevealData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<RevealClaim | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .reveal(state.trioId)
      .then((loaded) => {
        if (!cancelled) setReveal(loaded);
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof ApiError ? caught.message : 'Could not load the reveal.');
      });
    return () => {
      cancelled = true;
    };
  }, [api, state.trioId, state.round]);

  if (error) {
    return (
      <Column>
        <ErrorNote>{error}</ErrorNote>
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          Back to your report
        </button>
      </Column>
    );
  }

  if (!reveal) {
    return (
      <Column centred>
        <p style={{ margin: 0, opacity: 0.6 }}>Loading the reveal…</p>
      </Column>
    );
  }

  const errorCount = reveal.claims.filter((claim) => claim.status === 'ERROR').length;
  const trapCount = reveal.claims.filter((claim) => claim.status === 'TRUE').length;

  return (
    <Column>
      <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '28px', margin: 0 }}>The reveal</h2>
      <p style={{ margin: 0, fontSize: '14px', opacity: 0.72 }}>
        {errorCount} planted {errorCount === 1 ? 'error' : 'errors'}, {trapCount} that check out. Tap a
        marked phrase for what the fact sheet actually says.
      </p>

      <div
        className="card"
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', fontSize: '14px', lineHeight: 1.75 }}
      >
        <div className="card-kicker" style={{ margin: 0 }}>
          Document B · annotated
        </div>
        {reveal.annotatedMemo.map((paragraph, para) => (
          <p key={para} style={{ margin: 0 }}>
            {paragraph.map((sentence, index) => {
              const here = claimsAt(reveal.claims, para, index);
              if (here.length === 0) return <span key={index}>{sentence} </span>;

              // A sentence may carry more than one claim (§8.2). Marking the whole
              // sentence once, in the colour of the strongest thing in it, keeps the
              // memo readable; tapping opens each claim in turn.
              const anyError = here.some((claim) => claim.status === 'ERROR');
              const primary = here.find((claim) => claim.status === 'ERROR') ?? here[0]!;
              const chosen = selected !== null && here.some((claim) => claim.id === selected.id);

              return (
                <span
                  key={index}
                  role="button"
                  tabIndex={0}
                  data-claim-status={anyError ? 'ERROR' : 'TRUE'}
                  onClick={() => setSelected(chosen && here.length === 1 ? null : primary)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelected(primary);
                    }
                  }}
                  style={{
                    cursor: 'pointer',
                    borderRadius: '4px',
                    padding: '0 2px',
                    background: anyError
                      ? chosen
                        ? 'var(--color-accent-300)'
                        : 'var(--color-accent-100)'
                      : chosen
                        ? 'var(--color-accent-2-300)'
                        : 'var(--color-accent-2-200)',
                    borderBottom: anyError
                      ? '2px solid var(--color-accent-600)'
                      : '2px dashed var(--color-accent-2-700)',
                  }}
                >
                  {sentence}{' '}
                </span>
              );
            })}
          </p>
        ))}
      </div>

      {selected && (
        <div
          style={{
            background: selected.status === 'ERROR' ? 'var(--color-accent-100)' : 'var(--color-accent-2-100)',
            border: `1px solid ${selected.status === 'ERROR' ? 'var(--color-accent-200)' : 'var(--color-accent-2-300)'}`,
            borderRadius: 'var(--radius-lg)',
            padding: 'var(--space-4)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <span
            style={{
              alignSelf: 'flex-start',
              fontSize: '12px',
              fontWeight: 600,
              borderRadius: '999px',
              padding: '3px 12px',
              background: selected.status === 'ERROR' ? 'var(--color-accent-200)' : 'var(--color-accent-2-200)',
              color: selected.status === 'ERROR' ? 'var(--color-accent-900)' : 'var(--color-accent-2-900)',
            }}
          >
            {selected.status === 'ERROR'
              ? (selected.errorType ?? 'planted error').replace(/_/g, ' ')
              : 'Correct — this one was bait'}
          </span>
          <div style={{ fontSize: '14px', lineHeight: 1.55 }}>{selected.groundTruth}</div>
        </div>
      )}

      {reveal.correctedMemo && (
        <div
          className="card"
          style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', fontSize: '14px', lineHeight: 1.6 }}
        >
          <div className="card-kicker" style={{ margin: 0 }}>
            The corrected memo
          </div>
          {reveal.correctedMemo.map((block, index) => {
            if (block.type === 'heading') {
              return (
                <div key={index} className="card-title" style={{ margin: 0, fontSize: '16px' }}>
                  {block.text}
                </div>
              );
            }
            if (block.type === 'prose') {
              // The TO/FROM/RE header is one block with line breaks in it.
              const isHeader = block.text.startsWith('TO: ');
              return (
                <p
                  key={index}
                  style={{
                    margin: 0,
                    whiteSpace: 'pre-line',
                    ...(isHeader ? { fontSize: '12.5px', opacity: 0.7 } : {}),
                  }}
                >
                  {block.text}
                </p>
              );
            }
            return null;
          })}
        </div>
      )}

      {reveal.closingLine && (
        <div
          style={{
            background: 'var(--color-accent-2-800)',
            color: 'var(--color-neutral-100)',
            borderRadius: 'var(--radius-lg)',
            padding: 'var(--space-6)',
            fontFamily: 'var(--font-heading)',
            fontSize: '19px',
            lineHeight: 1.4,
            textWrap: 'pretty',
          }}
        >
          {reveal.closingLine}
        </div>
      )}

      {/* The prototype ended with "Back to start". There is no start to go back to: after
          round 1 the group waits for the presenter, and after round 2 the session is done. */}
      <div
        className="card"
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)', alignItems: 'flex-start' }}
      >
        {state.round === 1 ? (
          <>
            <div style={{ fontWeight: 600, fontSize: '14px' }}>Round 2 is next</div>
            <p style={{ margin: 0, fontSize: '13.5px', opacity: 0.78 }}>
              Stay on this screen. When the presenter starts round 2, a new memo will open here on its
              own — same job, different company.
            </p>
          </>
        ) : (
          <>
            <div style={{ fontWeight: 600, fontSize: '14px' }}>That's both rounds</div>
            <p style={{ margin: 0, fontSize: '13.5px', opacity: 0.78 }}>
              Your reports stay on this device for the rest of the session. The rest of the conversation
              happens in the room.
            </p>
          </>
        )}
        <button type="button" className="btn btn-ghost" style={{ padding: '4px 12px' }} onClick={onBack}>
          Back to your report
        </button>
      </div>
    </Column>
  );
};
