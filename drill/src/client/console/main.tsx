/**
 * Presenter console bundle — scaffolded empty; Phase 7 builds it.
 *
 * G8 is a build-time boundary, not a convention: nothing in this bundle's import graph
 * may reach a module that renders flags, scores, claim ids or ground truths. The
 * projected screen cannot leak what it cannot import.
 */
import { createRoot } from 'react-dom/client';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <main style={{ padding: '2rem', fontFamily: 'var(--font-body)' }}>
      <h1 style={{ fontFamily: 'var(--font-heading)' }}>Presenter console</h1>
      <p>Phase 7 builds this screen.</p>
    </main>,
  );
}
