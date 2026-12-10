// @ts-check
import { defineConfig } from 'astro/config';
import remarkSupersub from 'remark-supersub';
import { rehypeGermItalics } from './src/lib/germs.js';
import { rehypeSir } from './src/lib/rehype-sir.js';

const BASE = process.env.SITE_BASE || '/Cas-Clinique-Microbio';
const OLD = '/Cas-Clinique-Microbio';
const prefix = BASE === '/' ? '' : BASE.replace(/\/$/, '');

// Les cas contiennent des chemins d'images « /Cas-Clinique-Microbio/... » : on les réécrit selon la base configurée.
function remarkRebase() {
  const fix = (v) => (typeof v === 'string' ? v.split(`"${OLD}/`).join(`"${prefix}/`).split(`(${OLD}/`).join(`(${prefix}/`) : v);
  const walk = (n) => {
    if ((n.type === 'image' || n.type === 'link') && typeof n.url === 'string' && n.url.startsWith(OLD + '/')) n.url = prefix + n.url.slice(OLD.length);
    if (n.type === 'html') n.value = fix(n.value);
    if (n.children) n.children.forEach(walk);
  };
  return (tree) => walk(tree);
}

// https://astro.build/config
export default defineConfig({
  // Par défaut : ancien déploiement GitHub Pages. MicroClinic (Cloudflare) : SITE_URL=https://<domaine> et SITE_BASE=/
  site: process.env.SITE_URL || 'https://wa1l.github.io',
  base: process.env.SITE_BASE || '/Cas-Clinique-Microbio',
  trailingSlash: 'always',
  build: {
    inlineStylesheets: 'auto',
  },
  markdown: {
    gfm: true,
    remarkPlugins: [remarkSupersub, remarkRebase],
    rehypePlugins: [rehypeGermItalics, rehypeSir],
  },
});
