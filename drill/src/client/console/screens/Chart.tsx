import { Column } from './Chrome';

/**
 * /console/chart — the pooled result (§14.2).
 *
 * It renders its unavailable state and nothing else. The bars are counts of which
 * planted errors the room caught, which come from audit reports, which are Phase 9.
 * Placeholder bars on a projected screen would be read by thirty people as the room's
 * actual result.
 */
export const Chart = () => (
  <Column>
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '32px', margin: 0 }}>What the room caught</h2>
      <p style={{ margin: 0, opacity: 0.72 }}>One bar per planted error · anonymised</p>
    </div>

    <div
      className="card"
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', alignItems: 'flex-start' }}
    >
      <span className="tag tag-neutral">Phase 9 (audit agent)</span>
      <p style={{ margin: 0, maxWidth: '52ch' }}>
        The chart is not built yet. Its bars are counts of which planted errors the room caught, and
        those come from the audit reports, which Phase 9 produces. Nothing is shown here rather than
        something invented — this screen is projected, and a placeholder would be read as the result.
      </p>
    </div>
  </Column>
);
