// Petits utilitaires d'interface partagés (aucun innerHTML avec des données utilisateur).
import { CONTACT_EMAIL, contactHref } from '../lib/contact.js';
export const PLAN_LABELS = { fiches: 'Fiches de cours', cas: 'Cas cliniques', pack: 'Pack complet', pass_dems: 'Pass DEMS Microbiologie' };
export const PERIOD_LABELS = { monthly: '1 mois', yearly: '1 an', pass: '6 mois' };
export const STATUS_LABELS = { pending: 'En attente de vérification', approved: 'Validée', rejected: 'Refusée' };

export function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) n.append(c instanceof Node ? c : String(c));
  return n;
}
export const da = (n) => new Intl.NumberFormat('fr-FR').format(n) + ' DA';
export const fdate = (s) => new Date(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

// Message d'erreur pour l'utilisateur : jamais de détail technique, toujours un moyen de nous joindre.
export function problem(what = 'Une erreur est survenue.', subject = 'Problème sur MicroClinic') {
  return el('p', { class: 'mc-problem', role: 'alert' }, what + ' Réessayez plus tard. Si le problème continue, écrivez-nous à ',
    el('a', { href: contactHref(subject) }, CONTACT_EMAIL), '.');
}
export const problemText = (what = 'Une erreur est survenue.') => `${what} Réessayez plus tard. Si le problème continue, écrivez-nous à ${CONTACT_EMAIL}.`;
