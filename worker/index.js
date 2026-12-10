/* MicroClinic — Worker Cloudflare : contrôle d'accès au contenu payant.
 * Les pages statiques sont servies telles quelles ; seules les routes listées dans
 * wrangler.jsonc (run_worker_first) passent ici. Le jeton Supabase de l'utilisateur
 * (cookie mc_at, posé par le site) est vérifié par Supabase lui-même (RLS) : le Worker
 * ne détient aucune clé secrète. */
import { protectedKind, PLANS } from '../src/lib/access.js';

const SUPABASE_URL = 'https://zgzsfavsphyslorcfbhh.supabase.co';
const SUPABASE_KEY = 'sb_publishable_VBFOx3IZrQrPdajGzFWRVw_9YNg3Kv2';
const CACHE_MS = 60_000;
const cache = new Map(); // jeton -> { plans, until }

function cookie(req, name) {
  const m = (req.headers.get('Cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}

// Identifiant utilisateur lu dans le jeton (sa signature est vérifiée par Supabase lors de la requête).
function tokenSub(token) {
  try {
    const b = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const sub = JSON.parse(atob(b + '='.repeat((4 - (b.length % 4)) % 4))).sub;
    return /^[0-9a-f-]{36}$/i.test(sub) ? sub : null;
  } catch { return null; }
}

async function activePlans(token) {
  const hit = cache.get(token);
  if (hit && hit.until > Date.now()) return hit.plans;
  const sub = tokenSub(token);
  if (!sub) return null;
  const url = `${SUPABASE_URL}/rest/v1/subscriptions?select=plan&user_id=eq.${sub}&status=eq.active&ends_at=gt.${encodeURIComponent(new Date().toISOString())}`;
  const r = await fetch(url, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` } });
  if (r.status === 401 || r.status === 403) return null; // jeton invalide ou expiré
  if (!r.ok) throw new Error('supabase ' + r.status);
  const plans = (await r.json()).map((x) => x.plan);
  cache.set(token, { plans, until: Date.now() + CACHE_MS });
  if (cache.size > 5000) cache.clear();
  return plans;
}

function redirect(url, to, next) {
  const u = new URL(to, url);
  if (next) u.searchParams.set('next', next);
  return new Response(null, { status: 302, headers: { Location: u.toString(), 'Cache-Control': 'no-store' } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const kind = protectedKind(url.pathname);
    if (!kind) return env.ASSETS.fetch(request);

    const isJson = kind === 'search';
    const deny = (to) => isJson
      ? new Response(JSON.stringify({ error: 'abonnement requis' }), { status: 403, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
      : redirect(url, to, url.pathname);

    const token = cookie(request, 'mc_at');
    if (!token) return deny('/connexion/');

    let plans;
    try { plans = await activePlans(token); }
    catch { return new Response('Service momentanément indisponible. Réessayez dans un instant.', { status: 503 }); }
    if (plans === null) return deny('/connexion/');
    if (!plans.some((p) => PLANS[kind].includes(p))) return deny('/tarifs/');

    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    out.headers.set('Cache-Control', 'private, no-store');
    return out;
  },
};
