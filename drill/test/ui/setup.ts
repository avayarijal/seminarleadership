import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Vitest globals are off, so testing-library's automatic cleanup does not run. Without
// this, one test's DOM survives into the next and queries match twice.
afterEach(cleanup);
