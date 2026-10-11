import { useEffect, useState } from 'react';
import { ApiError, type Api, type AuditReport, type Flag, type TrioState } from '../lib/api';
import { Column, ErrorNote } from './Chrome';

/**
 * /report — this group's own report for the round just finished (§14.1).
 *
 * Order follows §14.1: the worked line, then Caught, Missed, False accusations,
 * Unevidenced, Unresolved, then the score. Developmental, never ranking — nothing here
 * compares one group to another, and nothing says the memo has been checked or is safe to
 * send. No arrangement of catches earns that, and the screen must not imply it.
 */
/**
 * What the group actually did, in counts.
 *
 * No denominator: "3 of 5" is read as 60% by people who sit exams, and the number of
 * planted errors is deliberately never stated before the reveal. The Missed section
 * below already shows everything that was left, so nothing is hidden by leaving the
 * total out — it just is not pre-divided into a grade.
 */
const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

const tally = (report: { caught: unknown[]; falseAccusations: unknown[] }): string => {
  const parts = [`${plural(report.caught.length, 'caught', 'caught')}`];
  if (report.falseAccusations.length > 0) {
    parts.push(
      `${plural(report.falseAccusations.length, 'flag on a claim that checked out', 'flags on claims that checked out')}`,
    );
  }
  return parts.join(' · ');
};

/** True when the penalties outran the catches and the floor (§14.1) did the rest. */
const floored = (report: { caught: unknown[]; falseAccusations: unknown[]; score: number }): boolean =>
  report.score === 0 && report.falseAccusations.length > report.caught.length;

const SECTION: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-3)',
};

const Entry = ({ accent, children }: { accent: string; children: React.ReactNode }) => (
  <div
    style={{
      display: 'flex',
      flexDirection: 'column',
      gap: '4px',
      borderLeft: `3px solid ${accent}`,
      paddingLeft: 'var(--space-3)',
    }}
  >
    {children}
  </div>
);

export const Report = ({
  api,
  state,
  onOpenReveal,
}: {
  api: Api;
  state: TrioState;
  onOpenReveal: () => void;
}) => {
  const [report, setReport] = useState<AuditReport | null>(null);
  // §8's caught entries carry a flagId, not the group's words. Joining against its own
  // catch list is what lets the report show a group what it actually wrote (§8.4 allows
  // reading after submit).
  const [claimByFlagId, setClaimByFlagId] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let handle: ReturnType<typeof setInterval> | undefined;
    let arrived = false;

    /** The report is here. Nothing further to ask for. */
    const stop = (): void => {
      arrived = true;
      if (handle !== undefined) clearInterval(handle);
    };

    const load = async (): Promise<void> => {
      try {
        const result = await api.report(state.trioId);
        if (cancelled) return;
        // 202: still generating. Keep asking — this is what the interval is for.
        if (result.status === 'generating') return;
        stop();
        setReport(result.report);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof ApiError ? caught.message : 'Could not load your report.');
      }
    };

    void load();
    void api
      .flags(state.trioId)
      .then(({ flags }) => {
        if (!cancelled) {
          setClaimByFlagId(Object.fromEntries(flags.map((flag: Flag) => [flag.id, flag.claim])));
        }
      })
      .catch(() => {
        // The report still reads without it; the error types carry the meaning.
      });
    // TEMPORARY, with the rest of the polling: Phase 5's socket does not announce a
    // ready report (§10.5, deliberately), so the device asks until it is there — and
    // stops the moment it arrives.
    //
    // The stop is not a tidy-up. A report is read during the debrief, so the screen
    // stays mounted for minutes after the 200: polling on meant every group re-requesting
    // its finished report every two seconds, nine devices at once, on a venue's wifi,
    // while the presenter is talking over it.
    handle = setInterval(() => {
      if (arrived) return;
      void load();
    }, 2000);
    // Ordering guard: load()'s continuation cannot run before this effect body finishes,
    // so `handle` is always assigned by the time stop() needs it. If that ever stops
    // being true, this catches it rather than leaving an interval running.
    if (arrived) clearInterval(handle);

    return () => {
      cancelled = true;
      if (handle !== undefined) clearInterval(handle);
    };
  }, [api, state.trioId, state.round]);

  if (error) {
    return (
      <Column>
        <ErrorNote>{error}</ErrorNote>
      </Column>
    );
  }

  if (!report) {
    return (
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
          Your report is being prepared
        </h2>
        <p style={{ margin: 0, opacity: 0.72 }}>It will appear here on its own.</p>
      </Column>
    );
  }

  return (
    <Column>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '28px', margin: 0 }}>Audit report</h2>
        <span className="tag tag-accent">Group {state.name}</span>
        <span className="tag tag-neutral">Private to your group</span>
      </div>

      <p style={{ margin: 0, fontSize: '14.5px', lineHeight: 1.55 }}>{report.workedLine}</p>

      {report.degraded && (
        <div
          className="card"
          style={{ ...SECTION, background: 'var(--color-accent-100)', border: '1px solid var(--color-accent-200)' }}
        >
          <div style={{ fontWeight: 600, fontSize: '14px' }}>This report was not marked</div>
          <p style={{ margin: 0, fontSize: '13.5px' }}>
            The marking couldn't be completed for your group, so what follows lists what the memo actually
            got wrong rather than how your flags scored. Your flags are below, unmarked. Nothing here
            counts against you.
          </p>
        </div>
      )}

      {report.caught.length > 0 && (
        <div className="card" style={SECTION}>
          <div className="card-title" style={{ margin: 0 }}>
            Caught
          </div>
          {report.caught.map((entry) => (
            <Entry key={entry.flagId} accent="var(--color-accent-2-500)">
              <span className="tag tag-accent-2" style={{ alignSelf: 'flex-start' }}>
                {entry.errorType.replace(/_/g, ' ')}
              </span>
              {claimByFlagId[entry.flagId] && (
                <div style={{ fontSize: '13.5px' }}>{claimByFlagId[entry.flagId]}</div>
              )}
            </Entry>
          ))}
        </div>
      )}

      {report.missed.length > 0 && (
        <div className="card" style={SECTION}>
          <div className="card-title" style={{ margin: 0 }}>
            Missed
          </div>
          {report.missed.map((entry) => (
            <Entry key={entry.claimId} accent="var(--color-neutral-300)">
              <span className="tag tag-neutral" style={{ alignSelf: 'flex-start' }}>
                {entry.errorType.replace(/_/g, ' ')}
              </span>
              <div style={{ fontSize: '13.5px', opacity: 0.85 }}>{entry.groundTruth}</div>
            </Entry>
          ))}
        </div>
      )}

      {report.falseAccusations.length > 0 && (
        <div className="card" style={SECTION}>
          <div className="card-title" style={{ margin: 0 }}>
            False accusations
          </div>
          {report.falseAccusations.map((entry) => (
            <Entry key={entry.flagId} accent="var(--color-accent-500)">
              <div style={{ fontSize: '13.5px', fontWeight: 600 }}>{entry.claim}</div>
              <div style={{ fontSize: '13.5px', opacity: 0.85 }}>{entry.groundTruth}</div>
            </Entry>
          ))}
        </div>
      )}

      {report.unevidenced.length > 0 && (
        <div className="card" style={SECTION}>
          <div className="card-title" style={{ margin: 0 }}>
            Unevidenced
          </div>
          {report.unevidenced.map((entry) => (
            <div key={entry.flagId} style={{ fontSize: '13.5px' }}>
              <strong>{entry.claim}</strong> — a flag without evidence scores 0, even when the claim is a
              real error.
              {entry.note && <span style={{ opacity: 0.85 }}> {entry.note}</span>}
            </div>
          ))}
        </div>
      )}

      {report.unresolved.length > 0 && (
        <div className="card" style={SECTION}>
          <div className="card-title" style={{ margin: 0 }}>
            Unresolved
          </div>
          {report.unresolved.map((entry) => (
            <div key={entry.flagId} style={{ fontSize: '13.5px' }}>
              <strong>{entry.claim}</strong> — this flag didn't match a planted error.
            </div>
          ))}
        </div>
      )}

      <div
        style={{
          background: 'var(--color-accent-100)',
          borderRadius: 'var(--radius-lg)',
          padding: 'var(--space-4)',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
        }}
      >
        <div style={{ fontSize: '11px', letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.6 }}>
          Score
        </div>
        <div style={{ fontFamily: 'var(--font-heading)', fontSize: '46px', lineHeight: 1 }}>
          {report.score > 0 ? `+${report.score}` : report.score}
        </div>
        {/* This line used to restate the scoring rule — "+1 caught with evidence · 0 flag
            without evidence · −1 false accusation" — directly under the group's own
            number, where it reads as their tally. It is their tally now. */}
        <div style={{ fontSize: '12px', opacity: 0.6 }}>{tally(report)}</div>
        {floored(report) && (
          <div style={{ fontSize: '12px', opacity: 0.6 }}>A round does not score below zero.</div>
        )}
      </div>

      <button type="button" className="btn btn-primary btn-block" onClick={onOpenReveal}>
        See the reveal
      </button>
    </Column>
  );
};
