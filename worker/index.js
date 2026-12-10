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

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Encadré d'abonnement affiché à la place de la partie réservée.
function paywallHtml(kind, path, loggedIn) {
  const plan = kind === 'cases' ? 'cas' : 'fiches';
  const what = kind === 'cases' ? 'Le corrigé détaillé de ce cas est réservé' : 'La suite de cette fiche est réservée';
  const sub = '/abonnement/?plan=' + plan;
  const primary = loggedIn
    ? `<a class="pw-btn" href="${esc(sub)}">S'abonner</a><a class="pw-alt" href="/tarifs/">Voir toutes les offres</a>`
    : `<a class="pw-btn" href="/connexion/?mode=signup&amp;next=${esc(encodeURIComponent(sub))}">Créer un compte</a>`
      + `<a class="pw-alt" href="/connexion/?next=${esc(encodeURIComponent(path))}">Se connecter</a>`
      + `<a class="pw-alt" href="/tarifs/">Voir les offres</a>`;
  return `<style>.pw-fade{height:90px;margin-top:-90px;position:relative;background:linear-gradient(rgba(255,255,255,0),var(--bg,#fff));pointer-events:none}`
    + `.pw-box{margin:8px 0 28px;padding:26px 22px;border:1px solid var(--border-strong,#d6dbe4);border-radius:16px;background:var(--card,#fff);text-align:center;box-shadow:0 8px 28px rgba(15,23,42,.08)}`
    + `.pw-box .pw-t{margin:0 0 6px;font-size:20px;font-weight:800;color:var(--text,#111)}.pw-box p{margin:0 0 16px;color:var(--text-2,#555)}`
    + `.pw-acts{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;align-items:center}`
    + `.pw-btn{background:var(--violet,#0b6bcb);color:#fff!important;padding:11px 20px;border-radius:10px;font-weight:700;text-decoration:none}`
    + `.pw-alt{padding:11px 12px;font-weight:600;color:var(--violet,#0b6bcb)}`
    + `[data-preview] #case-actions{display:none}</style>`
    + `<div class="pw-fade"></div><div class="pw-box" id="paywall"><div style="font-size:30px">🔒</div>`
    + `<div class="pw-t">${what} aux abonnés</div>`
    + `<p>${loggedIn ? 'Votre compte n\'a pas encore d\'abonnement actif pour ce contenu.' : 'Créez votre compte gratuit puis choisissez une formule pour tout débloquer.'}</p>`
    + `<div class="pw-acts">${primary}</div></div>`;
}

// Aperçu : on sert la page en coupant la partie réservée (corrigé d'un cas, suite d'une fiche).
async function preview(request, env, kind, path, loggedIn) {
  const res = await env.ASSETS.fetch(request);
  const type = res.headers.get('Content-Type') || '';
  if (!res.ok || !type.includes('text/html')) {
    return redirect(new URL(request.url), loggedIn ? '/tarifs/' : '/connexion/', loggedIn ? null : path);
  }
  const box = paywallHtml(kind, path, loggedIn);
  let cut = false;
  let n = 0;
  const KEEP_FICHE = 2; // encadrés visibles dans l'aperçu d'une fiche
  const rw = new HTMLRewriter().on('body', { element(e) { e.setAttribute('data-preview', ''); } });
  if (kind === 'cases') {
    rw.on('.case-content > *', {
      element(e) {
        if (!cut && /^h[2-4]$/.test(e.tagName) && /^corrig/i.test(decodeURIComponent(e.getAttribute('id') || ''))) {
          cut = true;
          e.before(box, { html: true });
        }
        if (cut) e.remove();
      },
    });
  } else {
    // fiche : bandeau + 2 premiers encadrés, puis l'encadré d'abonnement en fin de feuille
    rw.on('.fiche-sheet .box', {
      element(e) { n++; if (n > KEEP_FICHE) { cut = true; e.remove(); } },
    }).on('.fiche-sheet > div > *', {
      element(e) { if (cut && !/\bcols\b/.test(e.getAttribute('class') || '')) e.remove(); },
    }).on('.fiche-sheet > div', {
      element(e) { if (!e.getAttribute('class')) e.onEndTag((end) => { end.before(box, { html: true }); }); },
    });
  }
  const out = new Response(rw.transform(res).body, res);
  out.headers.set('Cache-Control', 'private, no-store');
  out.headers.set('X-Robots-Tag', 'noindex');
  out.headers.delete('Content-Length');
  out.headers.delete('ETag');
  return out;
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
    if (!token) return isJson ? deny() : preview(request, env, kind, url.pathname, false);

    let plans;
    try { plans = await activePlans(token); }
    catch { return new Response('Service momentanément indisponible. Réessayez dans un instant.', { status: 503 }); }
    if (plans === null) return isJson ? deny() : preview(request, env, kind, url.pathname, false);
    if (!plans.some((p) => PLANS[kind].includes(p))) return isJson ? deny() : preview(request, env, kind, url.pathname, true);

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
