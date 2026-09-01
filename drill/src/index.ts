import { SessionObject } from './session-object';

export { SessionObject };

/**
 * Worker entry point. The API contract (§10) is a later phase; until then the
 * Worker answers everything with 501 rather than inventing routes.
 */
export default {
  async fetch(_request: Request, _env: Env): Promise<Response> {
    return new Response('Not Implemented', { status: 501 });
  },
} satisfies ExportedHandler<Env>;
