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
      <div
        style={{
          maxWidth: '560px',
          width: '100%',
          margin: '0 auto',
          padding: 'var(--space-4)',
          paddingBottom: '110px',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-4)',
        }}
      >
        <div className="seg" role="radiogroup" aria-label="Document" style={{ width: '100%' }}>
          <label className="seg-opt" style={{ flex: 1, justifyContent: 'center' }}>
            <input type="radio" name="vd-doc" checked={tab === 'A'} onChange={() => setTab('A')} />
            Document A · Fact sheet
          </label>
          <label className="seg-opt" style={{ flex: 1, justifyContent: 'center' }}>
            <input type="radio" name="vd-doc" checked={tab === 'B'} onChange={() => setTab('B')} />
            Document B · Memo
          </label>
        </div>

        {documentsError && <ErrorNote>{documentsError}</ErrorNote>}
        {!documents && !documentsError && <p style={{ margin: 0, opacity: 0.6 }}>Loading the documents…</p>}

        {documents && tab === 'A' && <DocumentA blocks={documents.documentA} />}
        {documents && tab === 'B' && (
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

        <Coach
          api={api}
          trioId={trioId}
          coachRemaining={state.coachRemaining}
          frozen={frozen}
          onBudgetChanged={onChanged}
        />
      </div>

      <div
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 25,
          padding: 'var(--space-4)',
          paddingTop: 'var(--space-6)',
          background: 'linear-gradient(to top, var(--color-bg) 55%, transparent)',
        }}
      >
        <div style={{ maxWidth: '560px', margin: '0 auto' }}>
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
