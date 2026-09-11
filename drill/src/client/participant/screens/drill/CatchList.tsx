import { useState } from 'react';
import type { Flag, MemoSpan } from '../../lib/api';
import { claimIsUsable, flagCountLabel } from '../../lib/drill';
import { ErrorNote } from '../Chrome';

export interface DraftFlag {
  flagId: string | null;
  claim: string;
  evidence: string;
  source: 'tap' | 'typed';
  /** Carried through an edit untouched; the server ignores it on PATCH. */
  memoSpan: MemoSpan | null;
}

/**
 * The catch list and its inline form.
 *
 * Not autosaved (D10, §10.4). The form opens empty or pre-filled and nothing reaches the
 * server until save is pressed; cancel discards without a request. What changed from the
 * prototype is that save requires a claim but not evidence — a trio marks the suspicious
 * sentences fast, then justifies each against the fact sheet, which is the only way an
 * eight-minute round actually gets worked.
 */
export const CatchList = ({
  flags,
  draft,
  busy,
  frozen,
  highlightedFlagIds,
  onOpenForm,
  onDraftChange,
  onCancel,
  onSave,
  onEdit,
  onDelete,
}: {
  flags: Flag[];
  draft: DraftFlag | null;
  busy: boolean;
  frozen: boolean;
  highlightedFlagIds: readonly string[];
  onOpenForm: () => void;
  onDraftChange: (draft: DraftFlag) => void;
  onCancel: () => void;
  onSave: () => void;
  onEdit: (flag: Flag) => void;
  onDelete: (flag: Flag) => void;
}) => {
  const [localError, setLocalError] = useState<string | null>(null);

  const save = (): void => {
    if (!draft) return;
    if (!claimIsUsable(draft.claim)) {
      setLocalError('Add the memo claim you are flagging.');
      return;
    }
    setLocalError(null);
    onSave();
  };

  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
      {/* catch-head and catch-form are ordered, not moved: above the breakpoint the form
          opens directly under the memo instead of below however many flags are already
          written, and CSS order does that without the element leaving the DOM — so a
          window resized mid-edit keeps what has been typed. */}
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

      {flags.length === 0 && !draft && (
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

      {draft && (
        <div
          className="catch-form"
          style={{
            background: 'var(--color-accent-100)',
            borderRadius: 'var(--radius-md)',
            padding: 'var(--space-3)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-3)',
          }}
        >
          <div style={{ fontWeight: 600, fontSize: '14px' }}>{draft.flagId ? 'Edit flag' : 'Add flag'}</div>

          {/* Only for a new flag typed by hand. §8: a flag with no memoSpan marks nothing
              on the memo, which is correct and completely invisible — a trio watches a
              tapped sentence light up, adds one by hand, and sees nothing happen. The
              system's voice, so sage rather than terracotta (TOKENS.md): this is the rule
              speaking, not the trio's own mark. */}
          {!draft.flagId && draft.source === 'typed' && (
            <p
              style={{
                margin: 0,
                fontSize: '12px',
                background: 'var(--color-accent-2-100)',
                color: 'var(--color-accent-2-800)',
                borderRadius: 'var(--radius-sm)',
                padding: '6px 10px',
              }}
            >
              A flag added by hand isn't marked on the memo — it wasn't pointed at a sentence. It still
              counts the same.
            </p>
          )}

          <div className="field">
            <label htmlFor="vd-claim">Memo claim</label>
            <textarea
              className="input"
              id="vd-claim"
              rows={2}
              style={{ borderRadius: 'var(--radius-lg)', fieldSizing: 'content', minHeight: '3.2em', overflow: 'auto' } as React.CSSProperties}
              placeholder="The sentence or claim from Document B"
              value={draft.claim}
              onChange={(event) => onDraftChange({ ...draft, claim: event.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="vd-evid">Your evidence</label>
            <textarea
              className="input"
              id="vd-evid"
              rows={2}
              style={{ borderRadius: 'var(--radius-lg)', fieldSizing: 'content', minHeight: '3.2em', overflow: 'auto' } as React.CSSProperties}
              placeholder="What on the fact sheet contradicts it — cite it"
              value={draft.evidence}
              onChange={(event) => onDraftChange({ ...draft, evidence: event.target.value })}
            />
            <p style={{ margin: '4px 0 0', fontSize: '12px', opacity: 0.6 }}>
              You can save this now and come back to the evidence — but a flag with none scores nothing.
            </p>
          </div>

          {localError && <ErrorNote>{localError}</ErrorNote>}

          <div style={{ display: 'flex', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={onCancel}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
              {busy ? 'Saving…' : 'Save flag'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
