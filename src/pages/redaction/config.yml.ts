// Configuration de l'espace de rédaction (Sveltia CMS), générée au build pour proposer
// la liste à jour des fiches et des mots-clés de cas. Le JSON est du YAML valide.
import fs from 'node:fs';
import { getCollection } from 'astro:content';
import { BASE } from '../../lib/structure';

// Dépôt et branche que Cloudflare déploie. À changer ici si le site est déployé depuis une autre branche.
const REPO = 'wa1l/microbiologie-test';
const BRANCH = 'claude/dreamy-ramanujan-mrttwn';

// adresse publique du site (variable SITE_URL de Cloudflare, comme pour les liens de partage)
const SITE = (process.env.SITE_URL || 'https://microclinic.dallkurayaml.workers.dev').replace(/\/$/, '') + BASE;

const CATEGORIES = ['Nouveautés', 'Recommandations', 'Résistance', 'Antibiotiques', 'Antibiogramme', 'Bactériologie', 'Virologie', 'Mycologie', 'Parasitologie', 'Méthode de révision', 'DEMS', 'Article'];

export async function GET() {
  const idx = JSON.parse(fs.readFileSync('public/data/search-index.json', 'utf-8'));
  const tags = [...new Set(idx.cases.flatMap((c: any) => c.g || []))].sort((a: any, b: any) => a.localeCompare(b, 'fr'));
  const strip = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const fiches = (await getCollection('fiches'))
    .map((f) => ({ value: f.id, label: strip(f.data.title) + (f.data.subtitle ? ' — ' + strip(f.data.subtitle) : '') }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'));

  const config = {
    backend: {
      name: 'github',
      repo: REPO,
      branch: BRANCH,
      commit_messages: {
        create: 'Blog : nouvel article « {{slug}} »',
        update: 'Blog : mise à jour de « {{slug}} »',
        delete: 'Blog : suppression de « {{slug}} »',
        uploadMedia: 'Blog : ajout de l\'image « {{path}} »',
        deleteMedia: 'Blog : suppression de l\'image « {{path}} »',
      },
    },
    site_url: SITE,
    display_url: SITE,
    locale: 'fr',
    media_folder: 'public/images/blog',
    public_folder: `${BASE}/images/blog`,
    slug: { encoding: 'ascii', clean_accents: true, sanitize_replacement: '-' },
    collections: [
      {
        name: 'blog',
        label: 'Articles',
        label_singular: 'Article',
        description: 'Les articles publiés apparaissent sur la page Blog et sur l\'accueil, quelques minutes après l\'enregistrement.',
        folder: 'src/content/blog',
        create: true,
        delete: true,
        extension: 'md',
        format: 'frontmatter',
        slug: '{{slug}}',
        identifier_field: 'title',
        summary: '{{title}} · {{date | date(\'DD/MM/YYYY\')}}{{draft | ternary(\' · brouillon\', \'\')}}',
        sortable_fields: { fields: ['date', 'title'], default: { field: 'date', direction: 'descending' } },
        preview_path: '/blog/{{slug}}/',
        fields: [
          { label: 'Titre', name: 'title', widget: 'string', hint: 'Court et précis, comme une question ou une affirmation.' },
          { label: 'Résumé', name: 'description', widget: 'text', hint: '1 à 2 phrases : affiché dans la liste des articles et sur Google.' },
          { label: 'Date de publication', name: 'date', widget: 'datetime', time_format: false, date_format: 'DD/MM/YYYY', format: 'YYYY-MM-DD', default: '{{now}}' },
          { label: 'Catégorie', name: 'category', widget: 'select', options: CATEGORIES, default: 'Nouveautés' },
          { label: 'Brouillon (pas encore publié)', name: 'draft', widget: 'boolean', default: false, required: false,
            hint: 'Cochez pour enregistrer sans publier. Décochez quand l\'article est prêt.' },
          { label: 'Contenu', name: 'body', widget: 'markdown',
            hint: 'Titres, gras, listes, tableaux et images. Pour un germe en italique, utilisez l\'italique.' },
          { label: 'Mis à jour le', name: 'updated', widget: 'datetime', time_format: false, date_format: 'DD/MM/YYYY', format: 'YYYY-MM-DD', required: false,
            hint: 'Facultatif : à remplir si vous modifiez un article déjà publié.' },
          { label: 'Cas liés (thèmes)', name: 'keywords', widget: 'select', multiple: true, required: false, options: tags,
            hint: 'Facultatif : jusqu\'à 3 cas sur ces thèmes sont proposés sous l\'article.' },
          { label: 'Fiches liées', name: 'fiches', widget: 'select', multiple: true, required: false, options: fiches,
            hint: 'Facultatif : fiches de cours proposées sous l\'article.' },
        ],
      },
    ],
  };
  return new Response(JSON.stringify(config, null, 2), { headers: { 'Content-Type': 'application/yaml; charset=utf-8' } });
}
