// Cloudflare Worker entry point.
// Static files are served automatically from the assets directory; anything that
// isn't a file (like /api/chat) arrives here.
import { handleApi } from './ai.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, env);
    return env.ASSETS.fetch(request);
  },
};
