import { useEffect, useState, type ReactNode } from 'react';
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
 * /console/chart — the pooled result (§14.2), the board (§14.4) and, once round 2 is
 * out, the closing exhibit (§14.3).
 *
 * Laid out as panels across the width of a projector rather than down the 860px reading
 * column the rest of the console uses. The bars and the board are one exhibit, read
 * together — "this is what the room caught, and this is who caught it" — and a presenter
 * scrolling between them in front of the class is the thing the layout is for. The
 * arrangement is decided in theme.css, by width, the same way /drill's is (D28); below
 * 1100px the panels stack and nothing is lost.
 *
 * Bars are keyed to error type and pooled across whichever memos were in play, which
 * works because the round-1 packs share five types (§15). The denominator is stated,
 * not implied: if a report is missing, the chart says how many were counted rather than
 * quietly dividing by the number of groups in the room.
 */

/**
 * The spread's width. Wider than the 860px column elsewhere in the console, because two
 * panels of bars have to sit beside each other and still be read from the back of a room.
 * Exported so the control below the spread lines up with it rather than guessing.
 */
export const SPREAD_MAX = '1400px';

/**
 * How often the chart asks again while it is on the wall.
 *
 * Three seconds is short enough that a presenter standing in front of the screen never
 * gets as far as wondering whether it is stuck, and long enough to be nothing at all to
 * a Worker serving one room.
 */
export const CHART_REFRESH_MS = 3000;

const Spread = ({ children }: { children: ReactNode }) => (
  <div
    style={{
      maxWidth: SPREAD_MAX,
      width: '100%',
      margin: '0 auto',
      padding: 'var(--space-6) var(--space-4)',
    }}
  >
    <div className="console-spread">{children}</div>
  </div>
);

/**
 * One panel of the spread.
 *
 * Lighter than the ground rather than darker, which is what separates a panel from the
 * page under projector gamma — a surface a shade darker than the wall behind it reads as
 * a shadow from six metres back.
 */
const Panel = ({ full = false, children }: { full?: boolean; children: ReactNode }) => (
  <section
    className={full ? 'console-spread-full' : undefined}
    style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 'var(--space-4)',
      padding: 'var(--space-6)',
      background: 'var(--color-neutral-100)',
      border: '1px solid var(--color-divider)',
      borderRadius: 'var(--radius-lg)',
      // Grid children refuse to shrink below their content without this, which is what
      // lets the comparison table scroll inside its panel instead of widening the page.
      minWidth: 0,
    }}
  >
    {children}
  </section>
);

/**
 * Every panel is titled the same way and at the same size.
 *
 * The three are peers on one screen — none of them is a subsection of another — so none
 * of them gets a smaller heading than the others.
 */
const PanelHeading = ({ title, note, children }: { title: string; note: string; children?: ReactNode }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
    <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', margin: 0, lineHeight: 1.1 }}>{title}</h2>
    <p style={{ margin: 0, opacity: 0.72, fontSize: '14.5px' }}>{note}</p>
    {children}
  </div>
);

/** The rail alone. Shared by the stacked bar and the comparison's table cells. */
const Track = ({ bar, accent }: { bar: AggregateBar; accent: string }) => (
  <div style={{ height: '22px', borderRadius: '999px', background: 'var(--color-neutral-200)', overflow: 'hidden' }}>
    <div
      data-bar={bar.errorType}
      style={{
        height: '100%',
        width: `${(bar.outOf > 0 ? bar.caughtCount / bar.outOf : 0) * 100}%`,
        background: accent,
        borderRadius: '999px',
        transition: 'width 0.6s ease',
      }}
    />
  </div>
);

/** The round's own bars: the error type over its rail, the count on the right. */
const Bar = ({ bar, accent }: { bar: AggregateBar; accent: string }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 'var(--space-3)' }}>
      <span style={{ fontSize: '17px', fontWeight: 600 }}>{bar.errorType.replace(/_/g, ' ')}</span>
      <span style={{ fontFamily: 'var(--font-heading)', fontSize: '20px' }}>
        {CHART.outOf(bar.caughtCount, bar.outOf)}
      </span>
    </div>
    <Track bar={bar} accent={accent} />
  </div>
);

/**
 * The comparison's cell: a rail with its count beside it.
 *
 * The error type is not repeated here — it names the row, in its own column — so the two
 * rounds can be read across rather than hunted for in two separate stacks.
 */
const TrackCell = ({ bar, accent }: { bar: AggregateBar; accent: string }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
    <div style={{ flex: 1, minWidth: '90px' }}>
      <Track bar={bar} accent={accent} />
    </div>
    <span style={{ fontFamily: 'var(--font-heading)', fontSize: '20px', flex: 'none' }}>
      {CHART.outOf(bar.caughtCount, bar.outOf)}
    </span>
  </div>
);

/**
 * §14.3, the closing exhibit, as a table.
 *
 * One row per shared error type with the two rounds side by side. Read across a row and
 * the question the exhibit asks — did this failure survive a different document — is the
 * only thing the row can be about. Stacked, the same two bars invited the comparison the
 * note underneath spends three lines refusing.
 */
const Comparison = ({ comparison }: { comparison: ComparisonView }) => {
  const cell = { padding: 'var(--space-3) var(--space-2)', textAlign: 'left' as const, verticalAlign: 'middle' as const };
  // Defaulted rather than asserted. The server fills every shared type (§14.3), and a
  // payload that did not must leave an empty rail on a wall, not throw the screen away.
  const barFor = (bars: readonly AggregateBar[], errorType: string): AggregateBar =>
    bars.find((bar) => bar.errorType === errorType) ?? { errorType, caughtCount: 0, outOf: 0 };

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.07em', opacity: 0.6 }}>
            <th style={{ ...cell, width: '26%' }}>{CHART.errorTypeColumn}</th>
            <th style={cell}>{CHART.round1}</th>
            <th style={cell}>{CHART.round2}</th>
          </tr>
        </thead>
        <tbody>
          {comparison.sharedTypes.map((errorType) => (
            <tr key={errorType} style={{ borderTop: '1px solid var(--color-divider)' }}>
              <td style={cell}>
                <span style={{ fontSize: '17px', fontWeight: 600 }}>{errorType.replace(/_/g, ' ')}</span>
              </td>
              <td style={cell}>
                <TrackCell bar={barFor(comparison.round1, errorType)} accent="var(--color-accent-500)" />
              </td>
              <td style={cell}>
                <TrackCell bar={barFor(comparison.round2, errorType)} accent="var(--color-accent-2-500)" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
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
 * §14.4. The board.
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
    <>
      <PanelHeading title={BOARD.heading} note={BOARD.subheading}>
        {!view.round2Released && <p style={{ margin: 0, fontSize: '13px', opacity: 0.7 }}>{BOARD.awaitingRound2}</p>}
      </PanelHeading>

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
    </>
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
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .aggregate(sessionId, round)
      .then((loaded) => {
        if (cancelled) return;
        // Cleared on success. The chart retries by itself now, so a single blip on venue
        // wifi must not leave the error screen up for the rest of the debrief.
        setError(null);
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
  }, [api, sessionId, round, comparisonAvailable, revision, tick]);

  /**
   * The chart asks again, until every report is counted.
   *
   * `revision` moves only when a realtime event arrives, and §10.5 has no event for a
   * report landing — deliberately, because one would hand a participant device the
   * signal it needs to jump the release gate (G3). The presenter screen therefore
   * cannot be told that a late report finished; it has to ask. This also covers the
   * fallback path in shared/realtime.ts, where a blocked WebSocket means no event
   * reaches this client at all and `revision` never moves for the whole seminar.
   *
   * It stops once `reportsCounted` reaches `trioCount`: the round's bars cannot change
   * after that, and a projected screen should not keep a timer running for nothing.
   */
  const complete = view !== null && view.reportsCounted >= view.trioCount;
  useEffect(() => {
    if (complete) return;
    const timer = setInterval(() => setTick((previous) => previous + 1), CHART_REFRESH_MS);
    return () => clearInterval(timer);
  }, [complete]);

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
    <Spread>
      <Panel>
        <PanelHeading title={CHART.heading} note={CHART.subheading}>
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
        </PanelHeading>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          {view.bars.map((bar) => (
            <Bar key={bar.errorType} bar={bar} accent="var(--color-accent-500)" />
          ))}
        </div>

        {/* The false-accusation half of the marking scheme. It is the whole reason the
            memos carry claims that are true and look invented, so it stays on the wall
            next to the catches rather than being something the presenter remembers. */}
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
      </Panel>

      {board && (
        <Panel>
          <Board view={board} />
        </Panel>
      )}
      {/* No heading on this one. The copy already names the board, and titling a panel
          that has no board in it reads from the back of a room as a board with nothing
          in it — which is a different and worse claim about the groups' work. */}
      {boardFailed && !board && (
        <Panel>
          <p data-board-failed style={{ margin: 0, fontSize: '13.5px', opacity: 0.7 }}>
            {BOARD.unavailable}
          </p>
        </Panel>
      )}

      {comparison && (
        <Panel full>
          <PanelHeading title={CHART.comparisonHeading} note={CHART.comparisonNote} />
          <Comparison comparison={comparison} />
        </Panel>
      )}
    </Spread>
  );
};
