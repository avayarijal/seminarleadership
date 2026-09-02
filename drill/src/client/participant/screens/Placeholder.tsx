import { Column } from './Chrome';
import { PHASE_THAT_BUILDS, type ParticipantRoute } from '../lib/guard';

/**
 * A route the guard resolved to that this phase has not built.
 *
 * It says which phase builds it and shows nothing else. A stub with plausible-looking
 * content would be worse than an empty screen: someone would read it as working.
 */
export const Placeholder = ({ route }: { route: ParticipantRoute }) => (
  <Column centred>
    <span className="tag tag-neutral">{PHASE_THAT_BUILDS[route]}</span>
    <h2 style={{ fontFamily: 'var(--font-heading)', fontSize: '26px', margin: 0 }}>
      {route} is not built yet
    </h2>
    <p style={{ margin: 0, opacity: 0.72, maxWidth: '34ch' }}>
      The session has reached this screen, and {PHASE_THAT_BUILDS[route]} builds it.
    </p>
  </Column>
);
