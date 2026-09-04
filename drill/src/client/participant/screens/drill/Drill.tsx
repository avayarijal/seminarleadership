import { useCallback, useEffect, useState } from 'react';
import { ApiError, type Api, type Flag, type MemoSpan, type TrioDocuments, type TrioState } from '../../lib/api';
import { flagCountLabel, flagsMissingEvidence } from '../../lib/drill';
import { ErrorNote } from '../Chrome';
import { DocumentA, DocumentB } from './Documents';
import { CatchList, type DraftFlag } from './CatchList';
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
 * trio to the document they were on.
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
  const [highlightedFlagIds, setHighlightedFlagIds] = useState<string[]>([]);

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
    setHighlightedFlagIds([]);
    try {
      await api.submit(trioId);
      setConfirmOpen(false);
      onChanged();
    } catch (caught) {
      // The dialog stays open: a refused submit is not a submit (§10.4).
      if (caught instanceof ApiError && caught.code === 'flags_missing_evidence') {
        setHighlightedFlagIds(caught.flagIds ?? []);
      }
      setSubmitError(describe(caught));
    } finally {
      setBusy(false);
    }
  };

  const incomplete = flagsMissingEvidence(flags);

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
                // would cost the trio a slot: an error can only be caught once (§14.1).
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

          {/* Below the tabs, not inside them: the form asks for the fact sheet, which lives
              on the other tab. */}
          <CatchList
            flags={flags}
            draft={draft}
            busy={busy}
            frozen={frozen}
            highlightedFlagIds={highlightedFlagIds}
            onOpenForm={() => setDraft({ flagId: null, claim: '', evidence: '', source: 'typed', memoSpan: null })}
            onDraftChange={setDraft}
            onCancel={() => setDraft(null)}
            onSave={() => void save()}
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
                  setHighlightedFlagIds([]);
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
              {incomplete.length > 0 && (
                <p style={{ marginTop: 'var(--space-3)', color: 'var(--color-accent-700)', fontWeight: 600 }}>
                  {incomplete.length === 1
                    ? 'One flag still has no evidence.'
                    : `${incomplete.length} flags still have no evidence.`}{' '}
                  Every flag needs evidence. That's the whole game.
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
                disabled={busy || incomplete.length > 0}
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
