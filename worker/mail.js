/* E-mails transactionnels (Resend) déclenchés par un « Database Webhook » Supabase
 * sur la table payment_requests (UPDATE). Secrets du Worker (Cloudflare → Settings →
 * Variables and Secrets) :
 *   RESEND_API_KEY  clé API Resend
 *   WEBHOOK_SECRET  chaîne aléatoire, recopiée dans l'en-tête x-webhook-secret du webhook
 *   ADMIN_EMAIL     adresse qui reçoit l'alerte « nouveau reçu »
 *   MAIL_FROM       ex. « MicroClinic <contact@votre-domaine.com> » (domaine vérifié chez Resend)
 *   SITE_URL        ex. « https://votre-domaine.com »
 * Facultatif : alerte WhatsApp « nouveau reçu » via CallMeBot (gratuit, usage personnel)
 *   CALLMEBOT_PHONE   votre numéro au format international, ex. 213555123456
 *   CALLMEBOT_APIKEY  clé reçue de CallMeBot (Secret)
 */
const PLAN = { fiches: 'Fiches de cours', cas: 'Cas cliniques', pack: 'Pack complet', pass_dems: 'Pass DEMS Microbiologie' };
const PERIOD = { monthly: '1 mois', yearly: '1 an', pass: '6 mois' };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const da = (n) => new Intl.NumberFormat('fr-FR').format(n) + ' DA';

function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

function layout(title, body, cta, site) {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f5fb;font-family:Arial,Helvetica,sans-serif;color:#1a1d2e">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e4e6f2">
<tr><td style="background:linear-gradient(135deg,#0e4f9c,#0b6bcb 55%,#14b8a6);padding:22px 28px;color:#fff;font-size:20px;font-weight:bold">μ&nbsp; MicroClinic</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 14px;font-size:21px">${esc(title)}</h1>
<div style="font-size:15px;line-height:1.6;color:#4b5069">${body}</div>
${cta ? `<p style="margin:26px 0 6px"><a href="${esc(cta.href)}" style="background:#0b6bcb;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:bold;display:inline-block">${esc(cta.label)}</a></p>` : ''}
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e4e6f2;font-size:12px;color:#868cab">MicroClinic · Microbiologie clinique · DEMS Microbiologie<br><a href="${esc(site)}" style="color:#868cab">${esc(site.replace(/^https?:\/\//, ''))}</a></td></tr>
</table></td></tr></table></body></html>`;
}

async function send(env, to, subject, html) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, html }),
  });
  if (!r.ok) console.log('resend', r.status, await r.text());
}

export async function paymentHook(request, env, ctx) {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!env.WEBHOOK_SECRET || !same(request.headers.get('x-webhook-secret') || '', env.WEBHOOK_SECRET)) {
    return new Response('Forbidden', { status: 403 });
  }
  let p;
  try { p = await request.json(); } catch { return new Response('Bad request', { status: 400 }); }
  if (p.table !== 'payment_requests' || p.type !== 'UPDATE' || !p.record || !p.old_record) return new Response('ignored');
  const mail = !!(env.RESEND_API_KEY && env.MAIL_FROM);
  const wa = !!(env.CALLMEBOT_PHONE && env.CALLMEBOT_APIKEY);
  if (!mail && !wa) return new Response('notifications not configured');

  const r = p.record, o = p.old_record;
  const site = (env.SITE_URL || 'https://microclinic.dallkurayaml.workers.dev').replace(/\/$/, '');
  const what = `${PLAN[r.plan] || r.plan} · ${PERIOD[r.period] || r.period} · ${da(r.amount_da)}`;
  const jobs = [];

  if (!o.receipt_path && r.receipt_path && r.status === 'pending' && wa) {
    const text = `🧾 MicroClinic : nouveau reçu ${r.reference} — ${what}\n${r.email || ''}\n${site}/admin/#pending`;
    jobs.push(fetch(`https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(env.CALLMEBOT_PHONE)}&apikey=${encodeURIComponent(env.CALLMEBOT_APIKEY)}&text=${encodeURIComponent(text)}`)
      .then((x) => { if (!x.ok) console.log('callmebot', x.status); }, (e) => console.log('callmebot', e)));
  }
  if (!mail) { ctx.waitUntil(Promise.all(jobs)); return new Response('ok'); }
  if (!o.receipt_path && r.receipt_path && r.status === 'pending') {
    if (env.ADMIN_EMAIL) jobs.push(send(env, env.ADMIN_EMAIL, `🧾 Nouveau reçu ${r.reference} — ${da(r.amount_da)}`,
      layout('Nouveau reçu à vérifier', `<p><b>${esc(r.email || r.user_id)}</b><br>${esc(what)}<br>Référence : <b>${esc(r.reference)}</b></p>`,
        { href: `${site}/admin/#pending`, label: 'Ouvrir l’administration' }, site)));
    if (r.email) jobs.push(send(env, r.email, `Reçu bien reçu (${r.reference})`,
      layout('Nous avons bien reçu votre reçu', `<p>Merci ! Votre paiement <b>${esc(r.reference)}</b> (${esc(what)}) est en cours de vérification.</p><p>Votre accès est activé en général <b>sous 24 h</b>. Vous recevrez un e-mail de confirmation.</p>`,
        { href: `${site}/compte/`, label: 'Voir mon compte' }, site)));
  }
  if (o.status === 'pending' && r.status === 'approved' && r.email) {
    jobs.push(send(env, r.email, 'Votre abonnement MicroClinic est activé ✅',
      layout('Votre abonnement est activé', `<p>Votre paiement <b>${esc(r.reference)}</b> a été validé.</p><p>Formule : <b>${esc(what)}</b>. Bonne révision !</p>`,
        { href: `${site}/cases/`, label: 'Commencer à réviser' }, site)));
  }
  if (o.status === 'pending' && r.status === 'rejected' && r.email) {
    jobs.push(send(env, r.email, `Paiement ${r.reference} non validé`,
      layout('Votre paiement n’a pas pu être validé', `<p>Référence : <b>${esc(r.reference)}</b> (${esc(what)}).</p>${r.admin_note ? `<p>Motif : ${esc(r.admin_note)}</p>` : ''}<p>Vous pouvez envoyer un nouveau reçu depuis votre compte ou répondre à cet e-mail.</p>`,
        { href: `${site}/abonnement/`, label: 'Reprendre ma demande' }, site)));
  }
  ctx.waitUntil(Promise.all(jobs));
  return new Response('ok');
}
