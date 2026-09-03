import { useEffect, useState } from 'react';
import { ApiError, type AggregateBar, type AggregateView, type ComparisonView, type ConsoleApi } from '../lib/api';
import { Column } from './Chrome';
import { CHART } from '../copy';

/**
 * /console/chart — the pooled result (§14.2) and, once round 2 is out, the closing
 * exhibit (§14.3).
 *
 * Bars are keyed to error type and pooled across whichever memos were in play, which
 * works because the round-1 packs share five types (§15). The denominator is stated,
 * not implied: if a report is missing, the chart says how many were counted rather than
 * quietly dividing by the number of trios in the room.
 */
const Bar = ({ bar, accent }: { bar: AggregateBar; accent: string }) => {
  const proportion = bar.outOf > 0 ? bar.caughtCount / bar.outOf : 0;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 'var(--space-3)' }}>
        <span style={{ fontSize: '17px', fontWeight: 600 }}>{bar.errorType.replace(/_/g, ' ')}</span>
        <span style={{ fontFamily: 'var(--font-heading)', fontSize: '20px' }}>
          {CHART.outOf(bar.caughtCount, bar.outOf)}
        </span>
      </div>
      <div style={{ height: '22px', borderRadius: '999px', background: 'var(--color-neutral-200)', overflow: 'hidden' }}>
        <div
          data-bar={bar.errorType}
          style={{
            height: '100%',
            width: `${proportion * 100}%`,
            background: accent,
            borderRadius: '999px',
            transition: 'width 0.6s ease',
          }}
        />
      </div>
    </div>
  );
};

export const Chart = ({
  api,
  sessionId,
  round,
  comparisonAvailable,
  revision = 0,
}: {
  api: ConsoleApi;
  sessionId: string;
  round: 1 | 2;
  comparisonAvailable: boolean;
  /**
   * Bumped by the App on every realtime event. A report generated after the chart went
   * up would otherwise leave the projected screen quietly wrong — the counts are the
   * debrief, and a stale one is worse than a slow one.
   */
  revision?: number;
}) => {
  const [view, setView] = useState<AggregateView | null>(null);
  const [comparison, setComparison] = useState<ComparisonView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .aggregate(sessionId, round)
      .then((loaded) => {
        if (cancelled) return;
        setView((previous) => {
          // A quiet note, not an animation: bars redrawing under a room's eyes reads as
          // the chart being unsure of itself.
          if (previous && previous.reportsCounted !== loaded.reportsCounted) setUpdated(true);
          return loaded;
        });
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof ApiError ? caught.message : 'Could not load the chart.');
      });

    if (comparisonAvailable) {
      api
        .comparison(sessionId)
        .then((loaded) => {
          if (!cancelled) setComparison(loaded);
        })
        .catch(() => {
          // The round-1 chart still stands on its own.
        });
    }
    return () => {
      cancelled = true;
    };
  }, [api, sessionId, round, comparisonAvailable, revision]);

  if (error) {
    return (
      <Column>
        <p role="alert" style={{ margin: 0, color: 'var(--color-accent-700)', fontWeight: 600 }}>
          {error}
        </p>
      </Column>
    );
  }

  if (!view) {
    return (
      <Column centred>
        <p style={{ margin: 0, opacity: 0.6 }}>{CHART.loading}</p>
      </Column>
    );
  }

  const trapTotal = view.trueClaimFlags.reduce((sum, each) => sum + each.count, 0);

  return (
    <Column>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', margin: 0 }}>{CHART.heading}</h2>
        <p style={{ margin: 0, opacity: 0.72 }}>{CHART.subheading}</p>
        {updated && (
          <p data-updated style={{ margin: 0, fontSize: '13px', opacity: 0.7 }}>
            {CHART.updated}
          </p>
        )}
        {view.reportsCounted !== view.trioCount && (
          <p data-partial style={{ margin: 0, fontSize: '13px', color: 'var(--color-accent-700)' }}>
            {CHART.partial(view.reportsCounted, view.trioCount)}
          </p>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        {view.bars.map((bar) => (
          <Bar key={bar.errorType} bar={bar} accent="var(--color-accent-500)" />
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', fontSize: '14.5px' }}>
        <span
          style={{
            width: '12px',
            height: '12px',
            borderRadius: '999px',
            background: 'var(--color-accent-2-500)',
            flex: 'none',
          }}
        />
        <span>{trapTotal === 0 ? CHART.noTrap : CHART.trapLine(trapTotal)}</span>
      </div>

      {comparison && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '26px', margin: 0 }}>
              {CHART.comparisonHeading}
            </h3>
            <p style={{ margin: 0, fontSize: '13.5px', opacity: 0.72, maxWidth: '62ch' }}>{CHART.comparisonNote}</p>
          </div>

          {comparison.sharedTypes.map((errorType) => {
            const one = comparison.round1.find((bar) => bar.errorType === errorType)!;
            const two = comparison.round2.find((bar) => bar.errorType === errorType)!;
            return (
              <div key={errorType} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <span style={{ fontSize: '17px', fontWeight: 600 }}>{errorType.replace(/_/g, ' ')}</span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                    <span style={{ width: '70px', fontSize: '13px', opacity: 0.7 }}>{CHART.round1}</span>
                    <div style={{ flex: 1 }}>
                      <Bar bar={one} accent="var(--color-accent-500)" />
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                    <span style={{ width: '70px', fontSize: '13px', opacity: 0.7 }}>{CHART.round2}</span>
                    <div style={{ flex: 1 }}>
                      <Bar bar={two} accent="var(--color-accent-2-500)" />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Column>
  );
};
