// Règles d'accès partagées par le site (badges 🔒) et le Worker Cloudflare (vérification réelle).
import access from './access.json';
import structure from './structure.json';

// liste explicite des cas gratuits (partie/chapitre/cas) ; un cas absent de la structure est ignoré
const known = new Set(structure.flatMap((p) => p.chapters.flatMap((c) => c.cases.map((f) => `${p.slug}/${c.slug}/${f}`))));
const freeCases = new Set(access.freeCases.filter((k) => known.has(k)));
const freeFiches = new Set(access.freeFiches);

export const PLANS = access.plans;
export const FREE_CASES = [...freeCases];
export const isFreeCase = (part, chap, stem) => freeCases.has(`${part}/${chap}/${stem}`);
export const isFreeFiche = (slug) => freeFiches.has(slug);

/**
 * Décide si un chemin (sans préfixe de base) est protégé.
 * Renvoie null (public) ou le type de contenu : 'cases' | 'fiches' | 'search'.
 * Principe : tout ce qui est sous /cases/ et /fiches/ est protégé par défaut, sauf exceptions listées.
 */
export function protectedKind(pathname) {
  const path = pathname.replace(/\/index\.html$/, '/');
  if (path === '/data/search-index.json') return 'search';
  const seg = path.split('/').filter(Boolean);
  if (seg[0] === 'cases') {
    if (seg.length <= 3) return null;                                   // /cases/, pages de partie et de chapitre
    if (seg.includes('images')) return null;                            // figures des cas
    if (seg.length === 4 && isFreeCase(seg[1], seg[2], seg[3])) return null;
    return 'cases';
  }
  if (seg[0] === 'fiches') {
    if (seg.length === 1) return null;                                   // /fiches/
    if (seg.length === 2 && isFreeFiche(seg[1])) return null;
    return 'fiches';
  }
  return null;
}
