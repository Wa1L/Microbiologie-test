/* Antibiogrammes : cellules « S », « I », « R » (ou « SDD ») colorées selon leur sens. */
const RX = /^\s*\(?\s*(S|I|R|SDD|S\s*\/\s*I|I\s*\/\s*R)\s*\)?\s*\**\s*$/;
const text = (n) => (n.type === 'text' ? n.value : (n.children || []).map(text).join(''));
export function rehypeSir() {
  function walk(n) {
    if (n.type === 'element' && n.tagName === 'td') {
      const m = text(n).match(RX);
      if (m) {
        const v = m[1].replace(/\s/g, '');
        const k = v === 'S' ? 's' : v === 'R' ? 'r' : 'i';
        const cls = [].concat(n.properties.className || []);
        n.properties.className = cls.concat(['sir', 'sir-' + k]);
      }
    }
    (n.children || []).forEach(walk);
  }
  return (tree) => walk(tree);
}
