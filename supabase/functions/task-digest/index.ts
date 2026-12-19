// task-digest (upgrade/tasks): weekday 07:00 Winnipeg digest of follow-up tasks that are overdue or due today.
// Modeled on pricing-digest: each assignee is emailed their own list; the pricing digest recipients get the summary
// grouped by person, also posted to the configured Teams webhook. Called by .github/workflows/task-digest.yml.
// Gate: header x-internal-secret must equal env INTERNAL_SECRET (verify_jwt = false in config.toml).
// ENV: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, INTERNAL_SECRET, optional PORTAL_BASE_URL.
// Logic: ./handler.ts and ./digest.ts (tested in scripts/task-digest.test.ts).
import { corsHeaders } from '../_shared/cors.ts';
import { DEFAULT_PORTAL_BASE, loadPricingSettings, postTeams, restClient, sendResendEmail } from '../_shared/notifyTransport.ts';
import { digestRestPath, digestRowsFromRest } from './digest.ts';
import { handleTaskDigest, taskDigestAuthorized } from './handler.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  if (req.method !== 'POST') return json(405, { ok: false, error: 'POST only' });
  if (!taskDigestAuthorized(req, Deno.env.get('INTERNAL_SECRET'))) return json(401, { ok: false, error: 'Unauthorized' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceKey) return json(500, { ok: false, error: 'Function not configured' });
  const rest = restClient(supabaseUrl, serviceKey);
  const resendKey = Deno.env.get('RESEND_API_KEY');

  try {
    const r = await handleTaskDigest({
      portalBase: Deno.env.get('PORTAL_BASE_URL') || DEFAULT_PORTAL_BASE,
      now: () => new Date(),
      async loadSettings() {
        const s = await loadPricingSettings(rest);
        return { teamsUrl: s.teamsUrl, recipients: s.recipients };
      },
      async loadDue(today) {
        return digestRowsFromRest(await rest.get<Array<Record<string, unknown>>>(digestRestPath(today)));
      },
      sendEmail: (m) => sendResendEmail(resendKey, m),
      postTeams,
    });
    return json(r.status, r.body);
  } catch (e) {
    console.error('task-digest failed', e);
    return json(500, { ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});
