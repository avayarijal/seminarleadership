import type { Flag } from '../../lib/api';
import { flagCountLabel } from '../../lib/drill';

/**
 * The catch list: what this group has flagged so far, and the two controls for changing it.
 *
 * Read-only by design. The form that writes a flag used to live here, inline, which put it
 * below the memo and below however many flags were already written — so every edit was a
 * scroll away from the document it was about. It is now FlagSheet, pinned by Drill.tsx.
 * This component opens it and never renders it.
 */
export const CatchList = ({
  flags,
  frozen,
  highlightedFlagIds,
  onOpenForm,
  onEdit,
  onDelete,
}: {
  flags: Flag[];
  frozen: boolean;
  highlightedFlagIds: readonly string[];
  onOpenForm: () => void;
  onEdit: (flag: Flag) => void;
  onDelete: (flag: Flag) => void;
}) => {
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      {/* catch-head stays a named handle: the wide layout orders it, and the sheet's
          rules sit alongside it in theme.css. */}
      <div className="catch-head" style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
        <div className="card-title" style={{ margin: 0 }}>
          Catch list
        </div>
        <span className="tag tag-accent">{flagCountLabel(flags.length)}</span>
        <span style={{ flex: 1 }} />
        <button
          type="button"
          className="btn btn-secondary"
          style={{ padding: '6px 14px', fontSize: '13px' }}
          disabled={frozen}
          onClick={onOpenForm}
        >
          Add flag
        </button>
      </div>

      {flags.length === 0 && (
        <p style={{ margin: 0, fontSize: '13px', opacity: 0.6 }}>
          Nothing flagged yet. Every flag needs the memo claim and your evidence from the fact sheet.
        </p>
      )}

      {flags.map((flag) => {
        const highlighted = highlightedFlagIds.includes(flag.id);
        const missingEvidence = flag.evidence.trim() === '';

        return (
          <div
            key={flag.id}
            data-flag-id={flag.id}
            data-highlighted={highlighted ? 'true' : 'false'}
            style={{
              border: highlighted ? '2px solid var(--color-accent-600)' : '1px solid var(--color-divider)',
              background: highlighted ? 'var(--color-accent-100)' : undefined,
              borderRadius: 'var(--radius-md)',
              padding: 'var(--space-3)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <div style={{ fontSize: '13.5px', fontWeight: 600 }}>{flag.claim}</div>
            {missingEvidence ? (
              <div style={{ fontSize: '13px', color: 'var(--color-accent-700)' }}>
                Evidence: still to add
              </div>
            ) : (
              <div style={{ fontSize: '13px', opacity: 0.72 }}>Evidence: {flag.evidence}</div>
            )}
            <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: '3px 12px', fontSize: '12.5px' }}
                disabled={frozen}
                onClick={() => onEdit(flag)}
              >
                Edit
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: '3px 12px', fontSize: '12.5px' }}
                disabled={frozen}
                onClick={() => onDelete(flag)}
              >
                Delete
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
