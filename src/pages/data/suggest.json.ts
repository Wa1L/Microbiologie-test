/* Index léger et public pour l'autocomplétion : titres, chapitres, tags et une
 * courte accroche par cas. Le texte intégral (search-index.json) reste réservé aux abonnés. */
import fs from 'node:fs';
import { getCollection } from 'astro:content';
import { parts, BASE } from '../../lib/structure';

const strip = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

function teaser(t: string): string {
  const m = t.match(/Contexte clinique\s+(.*)/i);
  let s = (m ? m[1] : '').trim();
  if (s.length > 96) s = s.slice(0, 96).replace(/\s+\S*$/, '') + '…';
  return s;
}

export async function GET() {
  const idx = JSON.parse(fs.readFileSync('public/data/search-index.json', 'utf-8'));
  const partOf = (slug: string) => parts.find((p) => p.slug === slug);

  const cases = idx.cases.map((c: any) => {
    const p = partOf(c.p);
    const ch = p?.chapters.find((x) => x.slug === c.s);
    return { k: 'c', l: c.l, u: `${BASE}/${c.f}/`, p: c.p, s: c.s, c: ch ? ch.title : '', i: p ? p.icon : '📄', g: c.g.slice(0, 6), t: teaser(c.t) };
  });
  const chapters = parts.flatMap((p) => p.chapters.map((ch) => ({
    k: 'h', l: ch.title, u: `${BASE}/cases/${p.slug}/${ch.slug}/`, c: `${p.roman} · ${p.title} · ${ch.count} cas`, i: p.icon,
  })));
  const fiches = (await getCollection('fiches')).map((f) => ({
    k: 'f', l: strip(f.data.title), u: `${BASE}/fiches/${f.id}/`, c: f.data.part, i: '🗂️',
  }));
  const posts = (await getCollection('blog')).filter((b) => !b.data.draft).map((b) => ({
    k: 'b', l: b.data.title, u: `${BASE}/blog/${b.id}/`, c: b.data.category, i: '📰',
  }));
  const tags = idx.tags.slice(0, 160).map((t: any) => ({ k: 't', l: t.n, n: t.c, u: `${BASE}/recherche/?tag=${encodeURIComponent(t.n)}`, i: '🏷️' }));

  return new Response(JSON.stringify({ v: 1, items: [...fiches, ...chapters, ...tags, ...posts, ...cases] }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
