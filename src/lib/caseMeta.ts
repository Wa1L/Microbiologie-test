/* Métadonnées affichées sur les cartes de cas : germe principal, type d'exercice,
 * difficulté estimée (1–3) et accroche. Calculées au build à partir du contenu. */
import fs from 'node:fs';
import { getCollection } from 'astro:content';
import { isGerm } from './germs.js';

export interface CaseMeta { germ: string; type: string; diff: number; teaser: string }

let memo: Record<string, CaseMeta> | null = null;

function clean(md: string) {
  return md.replace(/!\[[^\]]*\]\([^)]*\)|<[^>]+>/g, ' ').replace(/[*_`#>|]/g, ' ').replace(/\s+/g, ' ').trim();
}

function teaserOf(body: string) {
  const head = body.split(/^#{2,4} .*corrig/im)[0];
  const lines = head.split('\n').map((l) => l.trim()).filter(Boolean);
  const skip = /^(#|\||SOURCE\b|Date\b|Nom\b|Technique\s*:|!\[|<)/i;
  const pick = (ok: (l: string) => boolean) => lines.find((l) => !skip.test(l) && ok(clean(l)));
  let line = pick((c) => c.length >= 30 && /^[«(]?[A-ZÀ-Ý0-9]/.test(c.replace(/^[\d.)\-–•\s]+/, ''))) || pick((c) => c.length >= 12) ||
    lines.find((l) => /^#{2,4} /.test(l) && !/^#+\s*(Cas\b|R[ée]ponse|Contexte)/i.test(l)) || '';
  let t = clean(line)
    .replace(/^[-–—•,;:.\s]+/, '')
    .replace(/^\(?session[^)]*\)?\s*/i, '')
    .replace(/^(Exercice|Cas clinique)\s*(n[°o]?\s*)?\d*\s*[:.)-]?\s*/i, '')
    .replace(/^\d+\s*[.)-]\s*/, '');
  if (t.length < 15) {
    const alt = (head.match(/!\[([^\]]{8,})\]/) || [])[1];
    const base = alt ? alt.replace(/\s*[–—-]\s*.*$/, '') : /^\|/m.test(head) ? 'Tableau à interpréter' : '';
    t = base ? base + (t ? ' — ' + t : '') : t;
  }
  t = t.charAt(0).toUpperCase() + t.slice(1);
  if (t.length > 90) t = t.slice(0, 90).replace(/\s+\S*$/, '') + '…';
  return t;
}

export async function caseMeta(): Promise<Record<string, CaseMeta>> {
  if (memo) return memo;
  const idx = JSON.parse(fs.readFileSync('public/data/search-index.json', 'utf-8'));
  const tags: Record<string, string[]> = {};
  for (const c of idx.cases) tags[c.f.split('/').pop()] = c.g;

  const all = await getCollection('cases');
  const raw = all.map((e) => {
    const stem = e.id.split('/').pop()!;
    const body = e.body ?? '';
    const parts = body.split(/^#{2,4} .*corrig/im);
    const q = (parts[0].match(/\?/g) || []).length;
    const w = (parts[1] || '').split(/\s+/).length;
    return { stem, body, score: w + 30 * q, g: tags[stem] || [] };
  });
  const sorted = raw.map((r) => r.score).sort((a, b) => a - b);
  const t1 = sorted[Math.floor(sorted.length / 3)], t2 = sorted[Math.floor(sorted.length * 2 / 3)];

  memo = {};
  for (const r of raw) {
    const has = (t: string) => r.g.includes(t);
    const type = /cocher|QCM/i.test(r.body) ? 'QCM'
      : has('CMI / antibiogramme') || /\|\s*[SR]\s*\|/.test(r.body) ? 'Antibiogramme'
      : has('Sérologie') ? 'Sérologie'
      : ['ECBU', 'Hémoculture', 'Coproculture', 'PCR / test rapide'].some(has) ? 'Diagnostic'
      : 'Clinique';
    memo[r.stem] = {
      germ: r.g.find(isGerm) || '',
      type,
      diff: r.score <= t1 ? 1 : r.score <= t2 ? 2 : 3,
      teaser: teaserOf(r.body),
    };
  }
  return memo;
}
