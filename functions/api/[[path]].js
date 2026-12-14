// Cloudflare Pages Function: used only if this repo is deployed as a Pages project
// (instead of a Worker). Add a Workers AI binding named "AI" in the Pages project
// settings for the AI features to work there.
import { handleApi } from '../../worker/ai.js';

export const onRequest = ({ request, env }) => handleApi(request, env);
