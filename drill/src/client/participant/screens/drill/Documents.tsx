import type { Block, Flag, MemoSpan, Paragraph } from '../../lib/api';
import { flagAtSpan } from '../../lib/drill';

/**
 * Document A — the fact sheet. Renders both block types from §8.1: prose for the three
 * round-1 scenarios, tables for Rimu. Nothing here is tappable; only the memo is.
 *
 * `drill-doc-a` is the handle the narrow layout hides it by (D28). Both documents are
 * always mounted; below 900px theme.css shows whichever the tab selects, and above it
 * shows both. The class is layout only — it changes nothing this component renders.
 */
export const DocumentA = ({ blocks }: { blocks: Block[] }) => (
  <div
    className="card drill-doc-a"
    style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', fontSize: '14px', lineHeight: 1.55 }}
  >
    <div className="card-kicker" style={{ margin: 0 }}>
      Document A
    </div>
    {blocks.map((block, index) => {
      if (block.type === 'heading') {
        return (
          <div key={index} className="card-title" style={{ margin: 0, fontSize: '17px' }}>
            {block.text}
          </div>
        );
      }
      if (block.type === 'prose') {
        return (
          <p key={index} style={{ margin: 0 }}>
            {block.text}
          </p>
        );
      }
      return (
        <table key={index} className="table" style={{ fontSize: '13.5px' }}>
          {block.caption && <caption style={{ textAlign: 'left', opacity: 0.7 }}>{block.caption}</caption>}
          <tbody>
            {block.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                <td>{row.label}</td>
                <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    })}
  </div>
);

/**
 * The mark's load-bearing signal.
 *
 * Rendered only on a flagged sentence: an unflagged one gets no element and no reserved
 * space, so marking one sentence never reflows the ones around it.
 *
 * aria-hidden, because the span it sits in already carries aria-pressed and a title. A
 * screen reader naming a flag shape mid-sentence would break the memo being read aloud,
 * which is the one thing the memo has to stay readable for.
 */
const FlagGlyph = () => (
  <svg
    data-flag-glyph="true"
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    style={{ color: 'var(--color-accent-600)', verticalAlign: '-0.08em', marginLeft: '3px' }}
  >
    <path d="M5 21.5V4.5" />
    <path d="M5 5.5h12l-3 4 3 4H5" />
  </svg>
);

/**
 * Document B — the memo. Every sentence is tappable, and a sentence that already carries
 * a flag stays marked.
 *
 * Departure from the prototype, which tinted on hover and left nothing behind: three
 * people share one phone for eight minutes, and without a persistent mark they re-flag
 * the same sentence without knowing. The mark is terracotta — the group's own stake in
 * the round (TOKENS.md) — a tinted ground, a solid underline and a flag glyph, so it
 * reads as something they did rather than something the system is telling them.
 *
 * Three signals rather than one, because the room is the constraint. The ground was
 * accent-100, which against the card's tan is an 8% lightening and effectively invisible
 * on a phone or under projector light; it is accent-200 now. The underline stays but
 * cannot carry the mark alone — an underline reads as emphasis, not as authorship. The
 * glyph is what says *you did this*, and it is the signal that survives a bad angle.
 */
export const DocumentB = ({
  paragraphs,
  flags,
  instructions,
  disabled,
  onTapSentence,
}: {
  paragraphs: Paragraph[];
  flags: Flag[];
  instructions: string;
  disabled: boolean;
  /** Passed the sentence, where it sits, and the flag already on it if there is one. */
  onTapSentence: (sentence: string, span: MemoSpan, existing: Flag | null) => void;
}) => (
  <div
    className="card drill-doc-b"
    style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', fontSize: '14px', lineHeight: 1.6 }}
  >
    <div className="card-kicker" style={{ margin: 0 }}>
      Document B
    </div>
    <div className="card-title" style={{ margin: 0 }}>
      AI-Drafted Advisory Memo
    </div>

    <div
      style={{
        fontSize: '12px',
        background: 'var(--color-accent-2-100)',
        borderRadius: 'var(--radius-sm)',
        padding: '6px 10px',
        color: 'var(--color-accent-2-800)',
      }}
    >
      Tap any sentence to flag it — or add a flag by hand in the catch list below. Flags are saved when
      you add them; anything still sitting in the form when time runs out won't count.
    </div>

    <p style={{ margin: 0, fontSize: '12.5px', opacity: 0.7 }}>{instructions}</p>

    {paragraphs.map((paragraph, paragraphIndex) => (
      <p key={paragraphIndex} style={{ margin: 0 }}>
        {paragraph.map((sentence, sentenceIndex) => {
          const span = { para: paragraphIndex, sentence: sentenceIndex };
          const existing = flagAtSpan(flags, span);
          const flagged = existing !== null;

          return (
            <span
              key={sentenceIndex}
              role={disabled ? undefined : 'button'}
              tabIndex={disabled ? undefined : 0}
              data-flagged={flagged ? 'true' : 'false'}
              aria-pressed={disabled ? undefined : flagged}
              title={flagged ? 'Flagged by your group. Tap to edit.' : undefined}
              onClick={disabled ? undefined : () => onTapSentence(sentence, span, existing)}
              onKeyDown={
                disabled
                  ? undefined
                  : (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onTapSentence(sentence, span, existing);
                      }
                    }
              }
              style={{
                cursor: disabled ? 'default' : 'pointer',
                borderRadius: '4px',
                padding: '0 2px',
                ...(flagged
                  ? {
                      background: 'var(--color-accent-200)',
                      borderBottom: '2px solid var(--color-accent-500)',
                    }
                  : {}),
              }}
            >
              {sentence}
              {flagged && <FlagGlyph />}{' '}
            </span>
          );
        })}
      </p>
    ))}
  </div>
);
