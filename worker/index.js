/* MicroClinic — Worker Cloudflare : contrôle d'accès au contenu payant.
 * Les pages statiques sont servies telles quelles ; seules les routes listées dans
 * wrangler.jsonc (run_worker_first) passent ici. Le jeton Supabase de l'utilisateur
 * (cookie mc_at, posé par le site) est vérifié par Supabase lui-même (RLS) : le Worker
 * ne détient aucune clé secrète. */
import { protectedKind, PLANS } from '../src/lib/access.js';
import { paymentHook } from './mail.js';

const SUPABASE_URL = 'https://zgzsfavsphyslorcfbhh.supabase.co';
const SUPABASE_KEY = 'sb_publishable_VBFOx3IZrQrPdajGzFWRVw_9YNg3Kv2';
const CACHE_MS = 60_000;
const cache = new Map(); // jeton -> { plans, until }
const devCache = new Map(); // jeton|appareil -> { ok, until }
const DEV_RE = /^[0-9a-f-]{36}$/;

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

// 2 appareils par compte : 'ok' | 'limit'. Si la fonction SQL n'est pas encore installée, on laisse passer.
async function deviceOk(token, dev, ua) {
  const key = token.slice(-24) + '|' + dev;
  const hit = devCache.get(key);
  if (hit && hit.until > Date.now()) return hit.ok;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/touch_device`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_device: dev, p_label: deviceLabel(ua) }),
  });
  if (r.status === 404) return true;
  if (!r.ok) throw new Error('supabase ' + r.status);
  const ok = (await r.json()) === 'ok';
  devCache.set(key, { ok, until: Date.now() + (ok ? 5 * 60_000 : 15_000) });
  if (devCache.size > 5000) devCache.clear();
  return ok;
}

function deviceLabel(ua = '') {
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iPhone/iPad' : /Windows/i.test(ua) ? 'Windows'
    : /Mac OS X/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : 'Appareil';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navigateur';
  return `${br} · ${os}`;
}

function redirect(url, to, next) {
  const u = new URL(to, url);
  if (next) u.searchParams.set('next', next);
  return new Response(null, { status: 302, headers: { Location: u.toString(), 'Cache-Control': 'no-store' } });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/hooks/payment') return paymentHook(request, env, ctx);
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

    const dev = cookie(request, 'mc_dev');
    if (!dev || !DEV_RE.test(dev)) return deny('/appareils/');
    let devOk;
    try { devOk = await deviceOk(token, dev, request.headers.get('User-Agent') || ''); }
    catch { return new Response('Service momentanément indisponible. Réessayez dans un instant.', { status: 503 }); }
    if (!devOk) {
      if (isJson) return deny();
      const u = new URL('/appareils/', url); u.searchParams.set('limit', '1'); u.searchParams.set('next', url.pathname);
      return new Response(null, { status: 302, headers: { Location: u.toString(), 'Cache-Control': 'no-store' } });
    }

    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    out.headers.set('Cache-Control', 'private, no-store');
    return out;
  },
};
