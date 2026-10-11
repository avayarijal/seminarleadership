import { useCallback, useEffect, useState } from 'react';
import { ApiError, type Api, type Flag, type MemoSpan, type TrioDocuments, type TrioState } from '../../lib/api';
import { flagCountLabel, flagsMissingEvidence } from '../../lib/drill';
import { ErrorNote } from '../Chrome';
import { DocumentA, DocumentB } from './Documents';
import { CatchList } from './CatchList';
import { FlagSheet, type DraftFlag } from './FlagSheet';
import { Coach } from './Coach';

/**
 * /drill — the working screen.
 *
 * Page order departs from the prototype: the catch list and the coach sit BELOW the tab
 * switcher rather than inside the Document B tab. In the prototype, switching to the
 * fact sheet hid the form that asks you to cite the fact sheet. Switching tabs now
 * changes only the document.
 *
 * One tree, two layouts (D28, §2.4). Everything below is rendered at every width and
 * the arrangement is decided entirely in theme.css: narrow keeps the tabs and the single
 * column, wide puts the two documents side by side with the catch list under the memo
 * and the coach in its own rail. Nothing here reads a width, a media query or a
 * user-agent — which is also why a window dragged across the breakpoint rearranges
 * rather than remounts, and an open flag form keeps what has been typed into it.
 *
 * `tab` still exists above the breakpoint and still holds whichever document was last
 * chosen; the wide layout simply stops honouring it, so shrinking the window returns the
 * group to the document they were on.
 */
export const Drill = ({
  api,
  state,
  onChanged,
}: {
  api: Api;
  state: TrioState;
  onChanged: () => void;
}) => {
  const trioId = state.trioId;
  const [tab, setTab] = useState<'A' | 'B'>('B');
  const [documents, setDocuments] = useState<TrioDocuments | null>(null);
  const [documentsError, setDocumentsError] = useState<string | null>(null);
  const [flags, setFlags] = useState<Flag[]>([]);
  const [draft, setDraft] = useState<DraftFlag | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const frozen = state.submittedAt !== null;

  // Documents are fetched per round: starting round 2 changes the scenario underneath.
  useEffect(() => {
    let cancelled = false;
    setDocuments(null);
    setDocumentsError(null);
    api
      .documents(trioId)
      .then((loaded) => {
        if (!cancelled) setDocuments(loaded);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setDocumentsError(caught instanceof ApiError ? caught.message : 'Could not load the documents.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [api, trioId, state.round]);

  const reloadFlags = useCallback(async () => {
    // Flags are reconciled from the server, never assumed (§12).
    const listed = await api.flags(trioId);
    setFlags(listed.flags);
  }, [api, trioId]);

  useEffect(() => {
    void reloadFlags().catch(() => setError('Could not load your catch list.'));
  }, [reloadFlags, state.round]);

  // A new round closes any open sheet. The sheet survives everything a group does inside a
  // round — that is its whole contract — but not the round ending underneath it: round 1's
  // half-written claim quoting round 1's memo has no meaning against round 2's, and this
  // component is never remounted between the two (App.tsx renders it without a key).
  useEffect(() => {
    setDraft(null);
  }, [state.round]);

  const describe = (caught: unknown): string =>
    caught instanceof ApiError ? caught.message : 'Could not reach the server. Try again.';

  const save = async (): Promise<void> => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      if (draft.flagId) {
        await api.updateFlag(trioId, draft.flagId, { claim: draft.claim, evidence: draft.evidence });
      } else {
        await api.createFlag(trioId, {
          claim: draft.claim,
          evidence: draft.evidence,
          source: draft.source,
          memoSpan: draft.memoSpan,
        });
      }
      setDraft(null);
      await reloadFlags();
      onChanged();
    } catch (caught) {
      setError(describe(caught));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (flag: Flag): Promise<void> => {
    // No confirmation, matching the prototype.
    setError(null);
    try {
      await api.deleteFlag(trioId, flag.id);
      await reloadFlags();
      onChanged();
    } catch (caught) {
      setError(describe(caught));
    }
  };

  const submit = async (): Promise<void> => {
    setBusy(true);
    setSubmitError(null);
    try {
      await api.submit(trioId);
      setConfirmOpen(false);
      onChanged();
    } catch (caught) {
      // The dialog stays open: a refused submit is not a submit (§10.4). The server no
      // longer refuses one for missing evidence, so nothing here reads error.flagIds.
      setSubmitError(describe(caught));
    } finally {
      setBusy(false);
    }
  };

  /**
   * The memo sentence the open draft points at.
   *
   * Resolved from the span against the memo this group was dealt, never from draft.claim —
   * the claim is the group's own words and stops matching the sentence the moment they
   * reword it. §8 is what makes this resolvable at all: memoSpan is set at creation and
   * never changed by an edit, so it still points where the group pointed.
   */
  const span = draft?.memoSpan ?? null;
  const draftSentence =
    span && documents ? documents.documentB[span.para]?.[span.sentence] ?? null : null;

  const incomplete = flagsMissingEvidence(flags);

  /**
   * Which rows the catch list marks.
   *
   * This used to be filled from the 422's `flagIds` — the server naming the flags that
   * had blocked the submit. Nothing refuses a submit for missing evidence now, so the
   * marks come from what the device already knows, and they appear while the group is
   * deciding rather than after it has been told no.
   */
  const highlightedFlagIds = confirmOpen ? incomplete.map((flag) => flag.id) : [];

  return (
    <>
      <div className="drill" data-tab={tab}>
        <div className="seg drill-tabs" role="radiogroup" aria-label="Document" style={{ width: '100%' }}>
          <label className="seg-opt" style={{ flex: 1, justifyContent: 'center' }}>
            <input type="radio" name="vd-doc" checked={tab === 'A'} onChange={() => setTab('A')} />
            Document A · Fact sheet
          </label>
          <label className="seg-opt" style={{ flex: 1, justifyContent: 'center' }}>
            <input type="radio" name="vd-doc" checked={tab === 'B'} onChange={() => setTab('B')} />
            Document B · Memo
          </label>
        </div>

        {/* Neither belongs to a column: they replace the documents rather than sit beside
            them, so in the wide grid they span the row. */}
        {documentsError && (
          <div className="drill-notice">
            <ErrorNote>{documentsError}</ErrorNote>
          </div>
        )}
        {!documents && !documentsError && (
          <p className="drill-notice" style={{ margin: 0, opacity: 0.6 }}>
            Loading the documents…
          </p>
        )}

        {/* Both documents are rendered whenever they have loaded. Narrow hides one by
            data-tab; wide shows both. Keeping them mounted is what gives each column its
            own scroll position, and what stops a resize from throwing either away. */}
        <div className="drill-col drill-col-a">
          {documents && <DocumentA blocks={documents.documentA} />}
        </div>

        <div className="drill-col drill-col-b">
          {documents && (
            <DocumentB
              paragraphs={documents.documentB}
              flags={flags}
              instructions={documents.instructions}
              disabled={frozen}
              onTapSentence={(sentence, span, existing) =>
                // A sentence that already carries a flag opens that flag. Adding a second
                // would cost the group a slot: an error can only be caught once (§14.1).
                setDraft(
                  existing
                    ? {
                        flagId: existing.id,
                        claim: existing.claim,
                        evidence: existing.evidence,
                        source: existing.source,
                        memoSpan: existing.memoSpan,
                      }
                    : { flagId: null, claim: sentence, evidence: '', source: 'tap', memoSpan: span },
                )
              }
            />
          )}

          {/* Pinned, and in the memo column at both widths: this is the form, and it
              stays put while the group reads either document (§12 — /drill's local state
              is an unsaved flag form and the tapped sentence, and neither belongs to a
              tab). Rendered once, arranged by theme.css. */}
          {draft && (
            <FlagSheet
              draft={draft}
              sentence={draftSentence}
              busy={busy}
              onDraftChange={setDraft}
              onCancel={() => setDraft(null)}
              onSave={() => void save()}
            />
          )}

          {/* A summary now, not a form: the sheet above writes the flags, this lists
              them. Still below the tabs rather than inside them, so switching document
              never hides a group's own catch list from it. */}
          <CatchList
            flags={flags}
            frozen={frozen}
            highlightedFlagIds={highlightedFlagIds}
            onOpenForm={() => setDraft({ flagId: null, claim: '', evidence: '', source: 'typed', memoSpan: null })}
            onEdit={(flag) =>
              setDraft({
                flagId: flag.id,
                claim: flag.claim,
                evidence: flag.evidence,
                source: flag.source,
                memoSpan: flag.memoSpan,
              })
            }
            onDelete={(flag) => void remove(flag)}
          />

          {error && <ErrorNote>{error}</ErrorNote>}

          {/* Submit lives with the catch list it submits. Narrow keeps it out of flow as
              the fixed bar built in Phase 6b; wide makes it sticky to the foot of this
              column's own scrollport, at the column's width rather than stretched across a
              laptop. One element, one handler — theme.css decides which it is. */}
          <div className="drill-submit">
            <div className="drill-submit-inner">
              <button
                type="button"
                className="btn btn-primary btn-block"
                disabled={frozen}
                onClick={() => {
                  setSubmitError(null);
                  setConfirmOpen(true);
                }}
              >
                Submit catch list · {flagCountLabel(flags.length)}
              </button>
            </div>
          </div>
        </div>

        <div className="drill-col drill-rail">
          <Coach
            api={api}
            trioId={trioId}
            coachRemaining={state.coachRemaining}
            frozen={frozen}
            onBudgetChanged={onChanged}
          />
        </div>
      </div>

      {confirmOpen && (
        <div className="dialog-backdrop">
          <div className="dialog" role="dialog" aria-modal="true">
            <div className="dialog-title">Submit as final?</div>
            <div className="dialog-body">
              Submitting {flagCountLabel(flags.length)} as final — you can't edit after this. Submit?
              {/* A warning, not a gate. It says what the cost is and lets the group
                  decide — they are the ones who can see the clock. */}
              {incomplete.length > 0 && (
                <p style={{ marginTop: 'var(--space-3)', color: 'var(--color-accent-700)', fontWeight: 600 }}>
                  {incomplete.length === 1
                    ? 'One flag has no evidence and will score nothing.'
                    : `${incomplete.length} flags have no evidence and will score nothing.`}{' '}
                  They will not count against you. Submit anyway?
                </p>
              )}
              {submitError && (
                <p style={{ marginTop: 'var(--space-3)' }}>
                  <ErrorNote>{submitError}</ErrorNote>
                </p>
              )}
            </div>
            <div className="dialog-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setConfirmOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void submit()}
              >
                Submit
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
