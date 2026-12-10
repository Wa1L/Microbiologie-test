/* Surligneur des cas cliniques.
 * Mode « Surligner » : la sélection de texte est surlignée aussitôt (puis désélectionnée) ;
 * un clic sur un surlignage l'efface. Hors de ce mode, le texte reste non sélectionnable
 * (protection du contenu) et la copie est bloquée dans tous les cas (protect.js).
 * Stockage : ccm_extra_v1.hl[cas] = [{ c, t, p, s, k }] (conteneur, texte, contexte avant/après,
 * couleur) — synchronisé avec le compte comme le reste de la progression (sync.js).
 * L'ancrage par citation (texte + contexte) résiste aux blocs ajoutés dynamiquement. */
(function () {
  var EXTRA = 'ccm_extra_v1';
  var CTX = 32, MAX_PER_CASE = 150, MAX_LEN = 1500;
  var COLORS = [['y', 'Jaune'], ['g', 'Vert'], ['p', 'Rose'], ['b', 'Bleu']];
  var SKIP = 'button, script, style, svg, .mc-wm, .qa-rate, .qp-prog, .qp-n, .hl-bar, [aria-hidden="true"]';

  var tool = document.querySelector('.hl-tool');
  var content = document.querySelector('.case-content');
  if (!tool || !content || document.body.hasAttribute('data-preview')) return;

  var key = location.pathname.replace(/\/index\.html$/, '/').replace(/\/+$/, '').split('/').pop();
  var on = false, color = 'y', rendering = false, bar = null, countEl = null;
  try { color = localStorage.getItem('mc_hl_color') || 'y'; } catch (e) {}

  function containers() {
    var out = [['c', content]];
    var q = document.getElementById('q-panel');
    if (q && !q.hidden) out.push(['q', q]);
    return out;
  }
  function readExtra() { try { return JSON.parse(localStorage.getItem(EXTRA) || '{}') || {}; } catch (e) { return {}; } }
  function list() { var x = readExtra(); return (x.hl && x.hl[key]) || []; }
  function save(l) {
    var x = readExtra(); x.hl = x.hl || {};
    if (l.length) x.hl[key] = l; else delete x.hl[key];
    try { localStorage.setItem(EXTRA, JSON.stringify(x)); } catch (e) {}
  }

  /* ---------- texte d'un conteneur : nœuds texte visibles dans l'ordre ---------- */
  function textNodes(root) {
    var nodes = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentElement;
        if (!p || p.closest(SKIP)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    while (w.nextNode()) nodes.push(w.currentNode);
    return nodes;
  }
  function index(root) {
    var nodes = textNodes(root), map = [], text = '', pos = 0;
    nodes.forEach(function (n) { map.push({ n: n, a: pos }); text += n.data; pos += n.data.length; });
    return { text: text, map: map };
  }
  // position (dans le texte du conteneur) d'un point (nœud, décalage) de la sélection
  function offsetOf(idx, node, off) {
    if (node.nodeType !== 3) {
      // point entre deux éléments : premier nœud texte qui suit
      var after = node.childNodes[off] || null, r = document.createRange();
      for (var i = 0; i < idx.map.length; i++) {
        var t = idx.map[i].n;
        r.selectNodeContents(t);
        if (after ? (after === t || after.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING || after.contains(t)) : node.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) return idx.map[i].a;
      }
      return idx.text.length;
    }
    for (var j = 0; j < idx.map.length; j++) if (idx.map[j].n === node) return idx.map[j].a + Math.min(off, node.data.length);
    // nœud ignoré (bouton…) : premier nœud retenu qui le suit
    for (var k = 0; k < idx.map.length; k++) if (node.compareDocumentPosition(idx.map[k].n) & Node.DOCUMENT_POSITION_FOLLOWING) return idx.map[k].a;
    return idx.text.length;
  }

  /* ---------- surligner une plage [a, b[ du texte d'un conteneur ---------- */
  var BAD_PARENT = /^(TABLE|TBODY|THEAD|TFOOT|TR|UL|OL|DL|COLGROUP|SELECT)$/;
  function wrap(idx, a, b, cls, i) {
    for (var m = 0; m < idx.map.length; m++) {
      var it = idx.map[m], n = it.n, s = it.a, e = s + n.data.length;
      if (e <= a || s >= b) continue;
      var from = Math.max(a, s) - s, to = Math.min(b, e) - s;
      if (to <= from) continue;
      if (BAD_PARENT.test(n.parentNode.nodeName) || !n.data.slice(from, to).trim()) continue;
      var target = n;
      if (from > 0) target = target.splitText(from);
      if (to - from < target.data.length) target.splitText(to - from);
      var mk = document.createElement('mark');
      mk.className = 'hl hl-' + cls; mk.dataset.hl = String(i);
      target.parentNode.insertBefore(mk, target);
      mk.appendChild(target);
    }
  }
  function unwrapAll() {
    document.querySelectorAll('mark.hl').forEach(function (mk) {
      var p = mk.parentNode;
      while (mk.firstChild) p.insertBefore(mk.firstChild, mk);
      p.removeChild(mk);
      p.normalize();
    });
  }
  // retrouve une citation : toutes les occurrences, la mieux entourée l'emporte
  function locate(text, h) {
    var best = -1, bestScore = -1, at = text.indexOf(h.t);
    while (at !== -1) {
      var before = text.slice(Math.max(0, at - h.p.length), at), after = text.slice(at + h.t.length, at + h.t.length + h.s.length);
      var sc = common(before.split('').reverse().join(''), h.p.split('').reverse().join('')) + common(after, h.s);
      if (sc > bestScore) { bestScore = sc; best = at; }
      at = text.indexOf(h.t, at + 1);
    }
    return best;
  }
  function common(a, b) { var i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; }

  function render() {
    rendering = true;
    obs.disconnect();
    unwrapAll();
    var l = list(), cs = containers();
    l.forEach(function (h, i) {
      var c = cs.filter(function (x) { return x[0] === h.c; })[0];
      if (!c) return;
      var idx = index(c[1]), at = locate(idx.text, h);
      if (at >= 0) wrap(idx, at, at + h.t.length, h.k, i);
    });
    paintCount(l.length);
    observe();
    rendering = false;
  }

  /* ---------- création / suppression ---------- */
  function fromSelection() {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return false;
    var r = sel.getRangeAt(0), cs = containers(), host = null;
    cs.forEach(function (c) { if (c[1].contains(r.commonAncestorContainer)) host = c; });
    if (!host) { sel.removeAllRanges(); return false; }
    var idx = index(host[1]);
    var a = offsetOf(idx, r.startContainer, r.startOffset), b = offsetOf(idx, r.endContainer, r.endOffset);
    sel.removeAllRanges();
    // pas d'espaces aux bords
    while (a < b && /\s/.test(idx.text[a])) a++;
    while (b > a && /\s/.test(idx.text[b - 1])) b--;
    if (b - a < 2) return false;
    if (b - a > MAX_LEN) { toast('Sélection trop longue : surlignez un passage plus court.'); return false; }
    var l = list();
    if (l.length >= MAX_PER_CASE) { toast('Limite de surlignages atteinte pour ce cas.'); return false; }
    l.push({ c: host[0], t: idx.text.slice(a, b), p: idx.text.slice(Math.max(0, a - CTX), a), s: idx.text.slice(b, b + CTX), k: color });
    save(l);
    render();
    return true;
  }
  function removeAt(i) {
    var l = list();
    if (!l[i]) return;
    l.splice(i, 1); save(l); render();
    toast('Surlignage effacé');
  }

  /* ---------- interface ---------- */
  function toast(msg) { if (window.mcToast) window.mcToast(msg); }
  function paintCount(n) {
    if (countEl) countEl.textContent = n ? n + ' surlignage' + (n > 1 ? 's' : '') : 'Aucun surlignage';
    var c = tool.querySelector('.hl-n');
    if (c) c.textContent = n ? String(n) : '';
  }
  function buildBar() {
    bar = document.createElement('div');
    bar.className = 'hl-bar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Surligneur');
    var sw = document.createElement('div'); sw.className = 'hl-sw';
    COLORS.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'hl-c hl-' + c[0]; b.dataset.c = c[0];
      b.setAttribute('aria-label', 'Couleur ' + c[1]); b.title = c[1];
      b.addEventListener('click', function () { color = c[0]; try { localStorage.setItem('mc_hl_color', color); } catch (e) {} paintColors(); });
      sw.appendChild(b);
    });
    var hint = document.createElement('span'); hint.className = 'hl-hint';
    hint.textContent = matchMedia('(pointer: coarse)').matches ? 'Sélectionnez du texte · touchez un surlignage pour l\'effacer' : 'Sélectionnez du texte · cliquez sur un surlignage pour l\'effacer';
    countEl = document.createElement('span'); countEl.className = 'hl-count';
    var clear = document.createElement('button'); clear.type = 'button'; clear.className = 'hl-btn'; clear.textContent = 'Tout effacer';
    clear.addEventListener('click', function () {
      var n = list().length; if (!n) return;
      if (!confirm('Effacer les ' + n + ' surlignage' + (n > 1 ? 's' : '') + ' de ce cas ?')) return;
      save([]); render(); toast('Surlignages effacés');
    });
    var done = document.createElement('button'); done.type = 'button'; done.className = 'hl-btn hl-done'; done.textContent = 'Terminé';
    done.addEventListener('click', function () { setOn(false); });
    var info = document.createElement('div'); info.className = 'hl-info'; info.append(hint, countEl);
    bar.append(sw, info, clear, done);
    document.body.appendChild(bar);
    paintColors();
  }
  function paintColors() {
    if (!bar) return;
    bar.querySelectorAll('.hl-c').forEach(function (b) { var s = b.dataset.c === color; b.classList.toggle('on', s); b.setAttribute('aria-pressed', String(s)); });
  }
  function setOn(v) {
    on = v;
    document.body.classList.toggle('hl-on', on);
    tool.setAttribute('aria-pressed', String(on));
    tool.classList.toggle('on', on);
    if (on && !bar) buildBar();
    if (bar) bar.hidden = !on;
    paintCount(list().length);
    if (!on) { var s = window.getSelection(); if (s) s.removeAllRanges(); }
  }
  tool.addEventListener('click', function () { setOn(!on); });

  // souris : à la fin du glisser ; tactile : quand la sélection ne bouge plus
  var touching = false, selTimer = null;
  document.addEventListener('mouseup', function (e) {
    if (!on || (bar && bar.contains(e.target))) return;
    setTimeout(fromSelection, 0);
  });
  document.addEventListener('touchstart', function () { touching = true; }, { passive: true });
  document.addEventListener('touchend', function () { touching = false; if (on) schedule(); }, { passive: true });
  document.addEventListener('selectionchange', function () { if (on && matchMedia('(pointer: coarse)').matches) schedule(); });
  function schedule() { clearTimeout(selTimer); selTimer = setTimeout(function () { if (!touching) fromSelection(); }, 900); }

  // clic sur un surlignage (mode actif) : effacer
  document.addEventListener('click', function (e) {
    if (!on) return;
    var mk = e.target.closest && e.target.closest('mark.hl');
    if (!mk) return;
    var s = window.getSelection();
    if (s && !s.isCollapsed) return;
    e.preventDefault();
    removeAt(parseInt(mk.dataset.hl, 10));
  });
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey || /input|textarea|select/i.test((document.activeElement || {}).tagName || '')) return;
    if (e.key === 'h' || e.key === 'H') { e.preventDefault(); setOn(!on); }
    else if (e.key === 'Escape' && on) setOn(false);
  });

  // le panneau de questions et les réponses sont construits par app.js : on redessine après
  var pending = null;
  var obs = new MutationObserver(function () {
    if (rendering) return;
    clearTimeout(pending); pending = setTimeout(render, 120);
  });
  function observe() {
    obs.observe(content, { childList: true, subtree: true });
    var q = document.getElementById('q-panel');
    if (q) obs.observe(q, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }
  // mise à jour depuis un autre appareil (sync.js recharge la page) ou un autre onglet
  addEventListener('storage', function (e) { if (e.key === EXTRA) render(); });

  if (document.readyState === 'complete') render();
  else addEventListener('load', render);
  observe();
})();
