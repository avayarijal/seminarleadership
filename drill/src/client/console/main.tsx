import { createRoot } from 'react-dom/client';
import { App } from './App';

/**
 * Presenter console bundle.
 *
 * G8 is a build-time boundary, not a convention: nothing in this bundle's import graph
 * may reach a module that renders flags, scores, claim ids or ground truths. The
 * projected screen cannot leak what it cannot import — test/ui/g8.spec.tsx asserts it.
 */
const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
