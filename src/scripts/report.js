// Formulaire « Signaler une anomalie » : enregistré dans Supabase (table reports, migration 06).
import { el, problemText } from './ui.js';

const CATS = {
  cas: [
    ['corrige', 'Erreur dans le corrigé type'],
    ['enonce', 'Erreur dans l\'énoncé ou les résultats'],
    ['affichage', 'Problème d\'affichage (tableau, image…)'],
    ['autre', 'Autre'],
  ],
  fiche: [
    ['contenu', 'Erreur ou imprécision dans le contenu'],
    ['affichage', 'Problème d\'affichage'],
    ['autre', 'Autre'],
  ],
  article: [
    ['contenu', 'Erreur ou imprécision dans le contenu'],
    ['affichage', 'Problème d\'affichage'],
    ['autre', 'Autre'],
  ],
};
const MAX = 2000;
let dlg = null;

function base() { return (document.documentElement.getAttribute('data-base') || '').replace(/\/$/, '') + '/'; }

function close() { if (dlg && dlg.open) dlg.close(); }

function shell(title, ...body) {
  if (!dlg) {
    dlg = el('dialog', { class: 'rp-dlg', 'aria-labelledby': 'rp-h' });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
    document.body.append(dlg);
  }
  dlg.textContent = '';
  dlg.append(el('div', { class: 'rp-box' },
    el('div', { class: 'rp-top' },
      el('h2', { id: 'rp-h' }, title),
      el('button', { type: 'button', class: 'rp-x', 'aria-label': 'Fermer', onclick: close }, '×')),
    ...body));
  if (!dlg.open) dlg.showModal();
}

async function open(btn) {
  const kind = btn.dataset.rpKind || 'cas';
  const title = btn.dataset.rpTitle || document.title;
  const { sb } = await import('./supabase-client.js');
  const { data } = await sb.auth.getSession();
  if (!data.session) {
    const next = encodeURIComponent(location.pathname);
    shell('Signaler une anomalie',
      el('p', { class: 'rp-p' }, 'Connectez-vous pour envoyer un signalement : nous pourrons ainsi vous répondre si besoin.'),
      el('div', { class: 'rp-foot' },
        el('button', { type: 'button', class: 'btn btn-ghost', onclick: close }, 'Annuler'),
        el('a', { class: 'btn btn-primary', href: `${base()}connexion/?next=${next}` }, 'Se connecter')));
    return;
  }

  const name = 'rp-cat';
  const cats = CATS[kind] || CATS.cas;
  const radios = cats.map(([v, l], i) => el('label', { class: 'rp-opt' },
    el('input', { type: 'radio', name, value: v, checked: i === 0 }), el('span', {}, l)));
  const ta = el('textarea', { id: 'rp-msg', rows: 5, maxlength: MAX, required: true,
    placeholder: kind === 'cas' ? 'Ex. : Question 2 — le corrigé indique « BLSE », mais la synergie est absente…' : 'Décrivez ce qui ne va pas et, si possible, la correction.' });
  const cnt = el('span', { class: 'rp-cnt' }, `0 / ${MAX}`);
  const err = el('p', { class: 'rp-err', role: 'alert' });
  const send = el('button', { type: 'submit', class: 'btn btn-primary' }, 'Envoyer');
  ta.addEventListener('input', () => { cnt.textContent = `${ta.value.length} / ${MAX}`; err.textContent = ''; });

  const form = el('form', { class: 'rp-form', novalidate: true },
    el('p', { class: 'rp-p' }, 'Concerne : ', el('b', {}, title)),
    el('fieldset', { class: 'rp-cats' }, el('legend', {}, 'Type de problème'), ...radios),
    el('label', { class: 'rp-lbl', for: 'rp-msg' }, 'Que faut-il corriger ?'),
    ta,
    el('div', { class: 'rp-meta' }, el('span', {}, 'Précisez la question ou le passage concerné.'), cnt),
    err,
    el('div', { class: 'rp-foot' },
      el('button', { type: 'button', class: 'btn btn-ghost', onclick: close }, 'Annuler'),
      send));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = ta.value.trim();
    if (message.length < 5) { err.textContent = 'Décrivez le problème en quelques mots (5 caractères minimum).'; ta.focus(); return; }
    const category = form.querySelector(`input[name="${name}"]:checked`)?.value || 'autre';
    send.disabled = true; send.textContent = 'Envoi…';
    const { error } = await sb.from('reports').insert({ kind, page: location.pathname.slice(0, 300), title: title.slice(0, 300), category, message: message.slice(0, MAX) });
    send.disabled = false; send.textContent = 'Envoyer';
    if (error) {
      console.error(error);
      err.textContent = /Trop de signalements/.test(error.message || '') ? 'Vous avez atteint la limite de signalements pour aujourd\'hui. Réessayez demain.' : problemText('Le signalement n\'a pas pu être envoyé.');
      return;
    }
    shell('Merci pour votre signalement',
      el('p', { class: 'rp-p' }, 'Il a bien été transmis. Nous vérifions chaque signalement et corrigeons le contenu si nécessaire.'),
      el('div', { class: 'rp-foot' }, el('button', { type: 'button', class: 'btn btn-primary', onclick: close }, 'Fermer')));
  });

  shell('Signaler une anomalie', form);
  ta.focus();
}

document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('.rp-open');
  if (!b) return;
  e.preventDefault();
  open(b).catch((x) => { console.error(x); shell('Signaler une anomalie', el('p', { class: 'rp-err' }, problemText('Le formulaire n\'a pas pu s\'ouvrir.'))); });
});
