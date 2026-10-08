import { Column } from './Chrome';

/**
 * /locked — submitted, waiting on the room (G3).
 *
 * Reports are held, never trickled: a group that submitted at minute two sits here until
 * the presenter releases, even though its report finished server-side long before. The
 * counts are the server's — the prototype hard-coded 9 groups.
 */
export const Locked = ({
  trioName,
  flagCount,
  submittedCount,
  expectedTrioCount,
}: {
  trioName: string;
  flagCount: number;
  submittedCount: number;
  expectedTrioCount: number;
}) => {
  const proportion = expectedTrioCount > 0 ? Math.min(1, submittedCount / expectedTrioCount) : 0;

  return (
    <Column centred>
      <svg
        width="30"
        height="30"
        viewBox="0 0 24 24"
        fill="none"
        stroke="var(--color-accent-700)"
        strokeWidth="2.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
        <path d="M7 11V7a5 5 0 0 1 10 0v4" />
      </svg>

      <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '26px', margin: 0 }}>
        Locked. Audit in progress.
      </h2>

      <p style={{ margin: 0, opacity: 0.78, maxWidth: '34ch' }}>
        Reports release when all groups are in —{' '}
        <strong>
          {submittedCount} of {expectedTrioCount}
        </strong>{' '}
        submitted.
      </p>

      <div
        style={{
          width: '220px',
          height: '10px',
          borderRadius: '999px',
          background: 'var(--color-neutral-200)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${proportion * 100}%`,
            background: 'var(--color-accent-500)',
            borderRadius: '999px',
            transition: 'width 0.8s ease',
          }}
        />
      </div>

      <div
        className="card"
        style={{
          padding: 'var(--space-3) var(--space-4)',
          display: 'flex',
          gap: 'var(--space-2)',
          alignItems: 'center',
        }}
      >
        <span style={{ fontWeight: 600, fontSize: '14px' }}>Group {trioName}</span>
        <span className="tag tag-accent">
          {flagCount} {flagCount === 1 ? 'flag submitted' : 'flags submitted'}
        </span>
      </div>

      <p
        style={{
          margin: 0,
          fontSize: '12px',
          opacity: 0.5,
          animation: 'vd-pulse 1.4s ease-in-out infinite',
        }}
      >
        Waiting on the room…
      </p>
    </Column>
  );
};
