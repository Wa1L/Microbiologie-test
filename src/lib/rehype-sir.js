/* Antibiogrammes : cellules « S », « I », « R » (ou « SDD ») en pastilles colorées ;
   chaque tableau est placé dans un conteneur défilant (1re colonne fixe sur téléphone). */
const RX = /^\s*\(?\s*(S|I|R|SDD|S\s*\/\s*I|I\s*\/\s*R|Sensible|R[ée]sistante?|Interm[ée]diaire)\s*\)?\s*\**\s*$/i;
const text = (n) => (n.type === 'text' ? n.value : (n.children || []).map(text).join(''));
export function rehypeSir() {
  function walk(n) {
    if (n.type === 'element' && n.tagName === 'td') {
      const m = text(n).match(RX);
      if (m) {
        const v = m[1].length > 4 ? m[1] : m[1].replace(/\s/g, '').toUpperCase();
        const k = /^s(ensible)?$/i.test(v) ? 's' : /^r/i.test(v) ? 'r' : 'i';
        const cls = [].concat(n.properties.className || []);
        n.properties.className = cls.concat(['sir', 'sir-' + k]);
        n.children = [{ type: 'element', tagName: 'span', properties: { className: ['sir-chip'] }, children: [{ type: 'text', value: v }] }];
      }
    }
    if (n.children) {
      n.children = n.children.map((c) => {
        if (c.type === 'element' && c.tagName === 'table') {
          walk(c);
          return { type: 'element', tagName: 'div', properties: { className: ['tbl-x'] }, children: [c] };
        }
        walk(c);
        return c;
      });
    }
  }
  return (tree) => walk(tree);
}
