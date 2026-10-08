import { useEffect, useState } from 'react';
import {
  ApiError,
  type AggregateBar,
  type AggregateView,
  type ComparisonView,
  type ConsoleApi,
  type LeaderboardRound,
  type LeaderboardView,
} from '../lib/api';
import { Column } from './Chrome';
import { BOARD, CHART } from '../copy';

/**
 * /console/chart — the pooled result (§14.2) and, once round 2 is out, the closing
 * exhibit (§14.3).
 *
 * Bars are keyed to error type and pooled across whichever memos were in play, which
 * works because the round-1 packs share five types (§15). The denominator is stated,
 * not implied: if a report is missing, the chart says how many were counted rather than
 * quietly dividing by the number of groups in the room.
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

/**
 * One group's score in one round, with the error types it caught underneath.
 *
 * Three states, kept distinct because conflating them misreports somebody's work in
 * front of them: a score, no report at all (an em dash — not a zero), and a score from
 * a failed audit, which is marked so a prize is never awarded over one.
 */
const RoundCell = ({ round }: { round: LeaderboardRound | null }) => {
  if (!round) {
    return (
      <span title={BOARD.noScoreNote} style={{ fontFamily: 'var(--font-heading)', fontSize: '22px', opacity: 0.4 }}>
        {BOARD.noScore}
      </span>
    );
  }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: '6px' }}>
      <span style={{ fontFamily: 'var(--font-heading)', fontSize: '22px' }}>{round.score}</span>
      {round.degraded && (
        <span
          data-degraded
          title={BOARD.degradedNote}
          style={{ fontSize: '11px', color: 'var(--color-accent-700)', fontWeight: 600 }}
        >
          !
        </span>
      )}
    </span>
  );
};

/**
 * §14.4. The board, below the bars.
 *
 * Why a table: it is read down a column from the back of a room, and the thing a reader
 * wants is one group's row against the others'. Rows are already ranked by the server,
 * so the order on screen is the order the prize is decided in.
 */
const Board = ({ view }: { view: LeaderboardView }) => {
  // Defaulted rather than trusted. This screen is projected, and a payload that arrives
  // without its arrays — an older Worker, a truncated response — must degrade to an
  // empty board, never to a blank wall.
  const rows = view.rows ?? [];
  const winners = new Set(view.winners ?? []);
  const cell = { padding: '8px var(--space-2)', textAlign: 'left' as const, verticalAlign: 'top' as const };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '26px', margin: 0 }}>{BOARD.heading}</h3>
        <p style={{ margin: 0, fontSize: '13.5px', opacity: 0.72, maxWidth: '62ch' }}>{BOARD.subheading}</p>
        {!view.round2Released && (
          <p style={{ margin: 0, fontSize: '13px', opacity: 0.7 }}>{BOARD.awaitingRound2}</p>
        )}
      </div>

      {rows.length === 0 ? (
        <p style={{ margin: 0, opacity: 0.7 }}>{BOARD.empty}</p>
      ) : (
        // A table is wider than a phone but this screen is a projector; the overflow
        // wrapper is here so a presenter checking the console on a laptop can still scroll.
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '15px' }}>
            <thead>
              <tr style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.07em', opacity: 0.6 }}>
                <th style={cell}>{BOARD.groupColumn}</th>
                {view.round1Released && <th style={cell}>{CHART.round1}</th>}
                {view.round2Released && <th style={cell}>{CHART.round2}</th>}
                {view.round1Released && view.round2Released && <th style={cell}>{BOARD.totalColumn}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const won = winners.has(row.trioName);
                const caught = [...new Set([...(row.round1?.errorTypes ?? []), ...(row.round2?.errorTypes ?? [])])];
                return (
                  <tr
                    key={row.trioName}
                    data-winner={won ? 'true' : undefined}
                    style={{
                      borderTop: '1px solid var(--color-divider)',
                      background: won ? 'var(--color-accent-100)' : 'transparent',
                    }}
                  >
                    <td style={cell}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
                          <strong>{row.trioName}</strong>
                          {won && (
                            <span className="tag" style={{ background: 'var(--color-accent)', color: 'var(--color-bg)' }}>
                              {BOARD.winner}
                            </span>
                          )}
                        </span>
                        <span style={{ fontSize: '12px', opacity: 0.65 }}>
                          {caught.length === 0
                            ? BOARD.nothingCaught
                            : `${BOARD.caughtLabel}: ${caught.map((each) => each.replace(/_/g, ' ')).join(', ')}`}
                        </span>
                      </div>
                    </td>
                    {view.round1Released && (
                      <td style={cell}>
                        <RoundCell round={row.round1} />
                      </td>
                    )}
                    {view.round2Released && (
                      <td style={cell}>
                        <RoundCell round={row.round2} />
                      </td>
                    )}
                    {view.round1Released && view.round2Released && (
                      <td style={cell}>
                        <span style={{ fontFamily: 'var(--font-heading)', fontSize: '24px' }}>
                          {row.total ?? BOARD.noScore}
                        </span>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {(view.winners ?? []).length > 0 && (
        <p data-winner-line style={{ margin: 0, fontSize: '17px', fontWeight: 600 }}>
          {(view.winners as string[]).length === 1
            ? BOARD.winnerLine(view.winners[0] as string)
            : BOARD.tiedLine(view.winners)}
        </p>
      )}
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
  const [board, setBoard] = useState<LeaderboardView | null>(null);
  const [boardFailed, setBoardFailed] = useState(false);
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

    // §14.4. Deliberately NOT routed into setError: that path early-returns and blanks
    // the whole screen, and the bars are the debrief — losing them because the prize
    // board failed would be the wrong trade in front of a room. A failure keeps whatever
    // the board last held and says so underneath.
    api
      .leaderboard(sessionId)
      .then((loaded) => {
        if (cancelled) return;
        setBoard(loaded);
        setBoardFailed(false);
      })
      .catch(() => {
        if (!cancelled) setBoardFailed(true);
      });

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

  const trapTotal = view.trueClaimFlagCount;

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

      {board && <Board view={board} />}
      {boardFailed && !board && (
        <p data-board-failed style={{ margin: 0, fontSize: '13.5px', opacity: 0.7 }}>
          {BOARD.unavailable}
        </p>
      )}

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
