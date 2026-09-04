import { useMemo } from 'react';
import { encode } from 'uqr';

/**
 * The lobby's QR code.
 *
 * Generated in the browser from the join URL, with no network call and no CDN — the
 * same reason the fonts are self-hosted (§6): venue wifi is the one component of this
 * system nobody in the presenter team controls, and a QR that fails to load is a room
 * of thirty people typing.
 *
 * `uqr` is the whole of the dependency: one MIT package, no transitive dependencies,
 * and only `encode` is imported, so the SVG/ANSI/Unicode renderers it also ships stay
 * out of the bundle. The matrix is drawn as SVG rects here rather than through its
 * string renderer, so the markup is React's and there is no dangerouslySetInnerHTML on
 * a projected screen.
 *
 * It never replaces the join code. A projector washes out, a back-row camera will not
 * focus, and a phone with no camera permission has nothing to point — the five
 * characters beside it are that phone's way in.
 */

/** One rect per horizontal run of dark modules, rather than one per module. */
const runs = (row: boolean[]): Array<{ start: number; length: number }> => {
  const out: Array<{ start: number; length: number }> = [];
  let start = -1;
  for (let x = 0; x <= row.length; x++) {
    if (row[x]) {
      if (start === -1) start = x;
    } else if (start !== -1) {
      out.push({ start, length: x - start });
      start = -1;
    }
  }
  return out;
};

/**
 * Four modules of clear space on every side, as the QR specification requires. Less and
 * some scanners will not find the symbol at all.
 */
const QUIET_ZONE = 4;

export const JoinQr = ({ url, label, size = 260 }: { url: string; label: string; size?: number }) => {
  const qr = useMemo(() => {
    try {
      // Medium correction: a projected code is a clean one, and a lower level keeps the
      // modules large, which is what actually decides whether the back row can scan it.
      return encode(url, { ecc: 'M', border: QUIET_ZONE });
    } catch {
      return null;
    }
  }, [url]);

  // A QR that cannot be built is not an error worth putting on a wall — the join code
  // above it still works, and this is the degraded mode.
  if (!qr) return null;

  return (
    <svg
      data-join-qr
      data-qr-url={url}
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      shapeRendering="crispEdges"
      style={{ display: 'block', background: '#ffffff', borderRadius: 'var(--radius-md)' }}
    >
      {qr.data.map((row, y) =>
        runs(row).map((run) => (
          <rect key={`${y}-${run.start}`} x={run.start} y={y} width={run.length} height={1} fill="#1a1a1a" />
        )),
      )}
    </svg>
  );
};
