import { useState } from 'react';
import type { MemoSpan } from '../../lib/api';
import { claimIsUsable } from '../../lib/drill';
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
 * The flag form, as a sheet that persists until it is answered.
 *
 * It used to sit inline in the catch list, below the memo. That made every flag a scroll
 * down to write and a scroll back up to read, and the flagged-sentence glyph has just made
 * acting on an existing flag cheap enough that the trip is the expensive part. So the form
 * is lifted out and pinned: the memo stays where it was, and the form comes to the group.
 *
 * Not autosaved (D10, §10.4). Nothing reaches the server until save is pressed; cancel
 * discards without a request. Save requires a claim but not evidence — a group marks the
 * suspicious sentences fast, then justifies each against the fact sheet, which is the only
 * way an eight-minute round actually gets worked.
 *
 * NOT MODAL, AND THIS IS THE POINT. It closes on save and on cancel and on nothing else:
 * not a tap outside, not a tab switch, not a scroll. The sequence it exists for is narrow
 * and it is the common one — open the sheet from Document B, switch to the Document A tab
 * to find the evidence, type it, save — and any dismiss-on-outside-interaction would break
 * exactly that. So: no backdrop, and `role="region"` rather than `role="dialog"`, which
 * would tell a screen reader this traps focus when it deliberately does not.
 *
 * Presentation is decided entirely in theme.css, by width, the same way the rest of /drill
 * is (D28, §2.4). One element, one set of state, two arrangements.
 */
export const FlagSheet = ({
  draft,
  sentence,
  busy,
  onDraftChange,
  onCancel,
  onSave,
}: {
  draft: DraftFlag;
  /**
   * The memo sentence this flag points at, resolved from its span by the caller — not
   * `draft.claim`, which is the group's own words and drifts from the sentence the moment
   * they reword it. Null for a flag typed by hand, which points at nothing.
   */
  sentence: string | null;
  busy: boolean;
  onDraftChange: (draft: DraftFlag) => void;
  onCancel: () => void;
  onSave: () => void;
}) => {
  const [localError, setLocalError] = useState<string | null>(null);

  const save = (): void => {
    if (!claimIsUsable(draft.claim)) {
      setLocalError('Add the memo claim you are flagging.');
      return;
    }
    setLocalError(null);
    onSave();
  };

  return (
    <div className="flag-sheet" data-flag-sheet="true" role="region" aria-label="Flag">
      <div className="flag-sheet-head">
        <div style={{ fontWeight: 600, fontSize: '14px' }}>{draft.flagId ? 'Edit flag' : 'Add flag'}</div>

        {/* The context slot. A group opens this sheet, switches to the fact sheet to find
            its evidence, and comes back — by which point the sentence is on the other tab
            or scrolled away. Quoting it here is what keeps the two documents comparable
            while only one of them is on screen. */}
        {sentence !== null ? (
          <blockquote
            data-flag-sheet-quote="true"
            style={{
              margin: 0,
              fontSize: '12.5px',
              lineHeight: 1.5,
              borderLeft: '3px solid var(--color-accent-500)',
              paddingLeft: 'var(--space-3)',
              color: 'var(--color-accent-900)',
            }}
          >
            {sentence}
          </blockquote>
        ) : (
          /* §8: a flag with no memoSpan marks nothing on the memo, which is correct and
             completely invisible — a group watches a tapped sentence light up, adds one by
             hand, and sees nothing happen. The system's voice, so sage rather than
             terracotta (TOKENS.md): this is the rule speaking, not the group's own mark. */
          <p
            data-flag-sheet-typed-note="true"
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
      </div>

      {/* The only part that scrolls. Everything a group needs to finish and dismiss the
          sheet is outside it, which is what keeps save and cancel reachable when a phone's
          keyboard is covering half the screen. */}
      <div className="flag-sheet-body">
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
      </div>

      <div className="flag-sheet-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
          {busy ? 'Saving…' : 'Save flag'}
        </button>
      </div>
    </div>
  );
};
