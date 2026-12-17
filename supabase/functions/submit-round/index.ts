// Supabase Edge Function: POST a day's shots; it replays them and saves the score.
// Deploy with: supabase functions deploy submit-round --no-verify-jwt
import { handle } from '../_shared/submit.js';

Deno.serve((req: Request) => handle(req, (k: string) => Deno.env.get(k) ?? ''));
