/* Noms de germes en italique partout (nomenclature binominale latine).
 * germHtml(texte déjà échappé) -> HTML avec <i class="g">…</i>. */
const GENERA = [
  'Staphylococcus', 'Streptococcus', 'Enterococcus', 'Escherichia', 'Klebsiella', 'Proteus', 'Enterobacter',
  'Serratia', 'Citrobacter', 'Morganella', 'Providencia', 'Salmonella', 'Shigella', 'Yersinia', 'Vibrio',
  'Campylobacter', 'Helicobacter', 'Pseudomonas', 'Acinetobacter', 'Haemophilus', 'Neisseria', 'Listeria',
  'Mycobacterium', 'Treponema', 'Chlamydia', 'Chlamydophila', 'Mycoplasma', 'Ureaplasma', 'Brucella',
  'Legionella', 'Bordetella', 'Clostridium', 'Clostridioides', 'Corynebacterium', 'Bacillus', 'Nocardia',
  'Actinomyces', 'Borrelia', 'Leptospira', 'Rickettsia', 'Coxiella', 'Bartonella', 'Francisella',
  'Pasteurella', 'Stenotrophomonas', 'Burkholderia', 'Moraxella', 'Gardnerella', 'Bacteroides',
  'Fusobacterium', 'Prevotella', 'Kingella', 'Aeromonas', 'Tropheryma', 'Cutibacterium', 'Propionibacterium',
  'Toxoplasma', 'Plasmodium', 'Candida', 'Aspergillus', 'Cryptococcus', 'Pneumocystis', 'Giardia',
  'Entamoeba', 'Leishmania', 'Trichomonas', 'Histoplasma', 'Mucor', 'Rhizopus', 'Trichophyton',
];
const SPECIES = 'aureus|epidermidis|saprophyticus|lugdunensis|haemolyticus|pyogenes|agalactiae|pneumoniae|' +
  'faecalis|faecium|coli|oxytoca|mirabilis|vulgaris|cloacae|marcescens|freundii|morganii|typhi|paratyphi|enterica|' +
  'pestis|enterocolitica|cholerae|jejuni|pylori|aeruginosa|baumannii|influenzae|meningitidis|gonorrhoeae|' +
  'monocytogenes|tuberculosis|bovis|leprae|avium|pallidum|trachomatis|psittaci|genitalium|urealyticum|melitensis|' +
  'pneumophila|pertussis|difficile|perfringens|tetani|botulinum|diphtheriae|anthracis|cereus|burgdorferi|' +
  'interrogans|burnetii|henselae|tularensis|multocida|maltophilia|catarrhalis|vaginalis|fragilis|kingae|' +
  'whipplei|acnes|gondii|falciparum|vivax|albicans|glabrata|auris|fumigatus|neoformans|jirovecii|intestinalis|' +
  'lamblia|histolytica|dysenteriae|sonnei|flexneri|mitis|sanguinis|gallolyticus|bovis|dysgalactiae|anginosus|' +
  'abortus|suis|canis|xylosoxidans|cepacia|pseudomallei|ducreyi|parainfluenzae|aerogenes|hominis|capitis';

const GEN = GENERA.join('|');
// « Staphylococcus aureus », « Staphylococcus spp. », « Salmonella », « S. aureus », « E. coli »
const RX = new RegExp(
  `(?<![\\w>-])((?:${GEN})(?: (?:${SPECIES}|spp?\\.)(?![\\w]))?|[A-Z]\\. (?:${SPECIES})(?![\\w]))`,
  'g'
);

export function germHtml(escaped) {
  if (!escaped) return escaped;
  return escaped.replace(RX, '<i class="g">$1</i>');
}

/** Variante pour un texte brut : échappe puis met les germes en italique. */
export function germText(raw) {
  const esc = String(raw).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return germHtml(esc);
}

/** Est-ce un nom de germe (pour choisir l'étiquette « germe » d'un cas) ? */
const VIRUSES = /^(Virus |VIH|CMV|EBV|HSV|VZV|Herp|Rub[ée]ole|Rougeole|Oreillons|Grippe|SARS|Dengue|Rage|Parvovirus|Ent[ée]rovirus|Rotavirus|Norovirus|Ad[ée]novirus|HPV|HTLV|Hantavirus)/i;
export function isGerm(tag) {
  return new RegExp(`^(?:${GEN})\\b`).test(tag) || VIRUSES.test(tag);
}

/* Plugin rehype : met en italique les germes dans le texte Markdown (hors italique/code/liens existants). */
export function rehypeGermItalics() {
  const SKIP = new Set(['em', 'i', 'code', 'pre', 'a', 'script', 'style', 'svg']);
  function walk(node) {
    if (!node.children) return;
    const out = [];
    for (const child of node.children) {
      if (child.type === 'element') {
        if (!SKIP.has(child.tagName)) walk(child);
        out.push(child);
      } else if (child.type === 'text' && RX.test(child.value)) {
        RX.lastIndex = 0;
        let last = 0, m;
        const v = child.value;
        while ((m = RX.exec(v))) {
          if (m.index > last) out.push({ type: 'text', value: v.slice(last, m.index) });
          out.push({ type: 'element', tagName: 'i', properties: { className: ['g'] }, children: [{ type: 'text', value: m[1] }] });
          last = m.index + m[1].length;
        }
        if (last < v.length) out.push({ type: 'text', value: v.slice(last) });
        RX.lastIndex = 0;
      } else {
        out.push(child);
      }
    }
    node.children = out;
  }
  return (tree) => walk(tree);
}

/** Côté navigateur : met en italique les germes dans les nœuds texte d'un élément. */
export function italicizeGerms(root) {
  if (!root || typeof document === 'undefined') return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && n.parentElement.closest('i, em, code') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const v = n.nodeValue;
    RX.lastIndex = 0;
    if (!RX.test(v)) continue;
    RX.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0, m;
    while ((m = RX.exec(v))) {
      if (m.index > last) frag.appendChild(document.createTextNode(v.slice(last, m.index)));
      const i = document.createElement('i'); i.className = 'g'; i.textContent = m[1]; frag.appendChild(i);
      last = m.index + m[1].length;
    }
    if (last < v.length) frag.appendChild(document.createTextNode(v.slice(last)));
    n.parentNode.replaceChild(frag, n);
  }
  RX.lastIndex = 0;
}
