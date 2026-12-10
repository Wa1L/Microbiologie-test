import { icon, partBadge, famBadge } from '../lib/icons.js';
import { italicizeGerms } from '../lib/germs.js';
/* Barre de recherche avec autocomplétion instantanée (fiches, chapitres, germes/tags,
 * articles, cas). Utilise /data/suggest.json (public, léger). Clavier : / ou Ctrl+K
 * pour ouvrir, ↑ ↓ pour choisir, Entrée pour ouvrir, Échap pour fermer. */
(function () {
  'use strict';
  var BASE = (document.documentElement.getAttribute('data-base') || '').replace(/\/$/, '');
  var KIND = { c: 'Cas', f: 'Fiches', b: 'Articles', t: 'Germes et thèmes', h: 'Chapitres' };
  var ORDER = ['c', 'f', 'b', 't', 'h'];
  var MAX = { c: 5, f: 4, b: 3, t: 3, h: 2 };
  // contenu payant montré verrouillé à qui n'a pas la formule (la recherche vend l'abonnement)
  function locked(it) {
    if (it.fr || (it.k !== 'c' && it.k !== 'f')) return false;
    var c = document.documentElement.classList;
    return !c.contains(it.k === 'c' ? 'sub-cases' : 'sub-fiches');
  }
  var data = null, loading = null;

  function norm(s) { return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function load() {
    if (data) return Promise.resolve(data);
    if (!loading) loading = fetch(BASE + '/data/suggest.json').then(function (r) { return r.json(); }).then(function (j) {
      data = j.items.map(function (it) {
        it._l = norm(it.l);
        it._h = norm([it.l, it.c || '', (it.g || []).join(' '), it.t || ''].join(' '));
        return it;
      });
      return data;
    });
    return loading;
  }

  function score(it, toks, q) {
    var s = 0;
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i], at = it._h.indexOf(t);
      if (at === -1) return -1;
      if (it._l.indexOf(t) === 0) s += 40;
      else if (it._l.indexOf(' ' + t) !== -1 || it._l.indexOf(t) !== -1) s += 24;
      else if (at === 0 || /[\s(/·-]/.test(it._h.charAt(at - 1))) s += 10;
      else s += 4;
    }
    if (it._l === q) s += 60;
    if (it.k === 't') s += Math.min(12, (it.n || 0) / 10);
    return s;
  }

  function search(q) {
    var nq = norm(q).trim();
    if (!nq) return [];
    var toks = nq.split(/\s+/).filter(Boolean);
    var buckets = {};
    data.forEach(function (it) {
      var s = score(it, toks, nq);
      if (s < 0) return;
      (buckets[it.k] = buckets[it.k] || []).push({ it: it, s: s });
    });
    var out = [];
    ORDER.forEach(function (k) {
      var b = buckets[k];
      if (!b) return;
      b.sort(function (x, y) { return y.s - x.s; });
      out.push({ k: k, total: b.length, items: b.slice(0, MAX[k]).map(function (x) { return x.it; }) });
    });
    return out;
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function mark(parent, text, toks) {
    // surligne les termes recherchés sans innerHTML
    var n = norm(text), i = 0, ranges = [];
    toks.forEach(function (t) { var a = n.indexOf(t); if (a !== -1) ranges.push([a, a + t.length]); });
    ranges.sort(function (a, b) { return a[0] - b[0]; });
    ranges.forEach(function (r) {
      if (r[0] < i) return;
      if (r[0] > i) parent.appendChild(document.createTextNode(text.slice(i, r[0])));
      parent.appendChild(el('mark', null, text.slice(r[0], r[1])));
      i = r[1];
    });
    if (i < text.length) parent.appendChild(document.createTextNode(text.slice(i)));
  }

  function mount(root) {
    var input = root.querySelector('input');
    var list = root.querySelector('.sb-list');
    var active = -1, links = [];
    var listId = list.id || ('sb-list-' + Math.random().toString(36).slice(2, 8));
    list.id = listId;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-controls', listId);
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-autocomplete', 'list');

    function open(v) { root.classList.toggle('open', v); input.setAttribute('aria-expanded', v ? 'true' : 'false'); }
    function setActive(i) {
      if (links[active]) links[active].classList.remove('on');
      active = i;
      if (links[active]) {
        links[active].classList.add('on');
        links[active].scrollIntoView({ block: 'nearest' });
        input.setAttribute('aria-activedescendant', links[active].id);
      } else input.removeAttribute('aria-activedescendant');
    }
    function fullUrl(q) { return BASE + '/recherche/?q=' + encodeURIComponent(q); }

    function render() {
      var q = input.value;
      list.textContent = '';
      links = []; active = -1;
      if (!q.trim()) { open(false); return; }
      var toks = norm(q).trim().split(/\s+/);
      var groups = search(q);
      groups.forEach(function (g) {
        var head = el('div', 'sb-group');
        head.appendChild(el('span', null, KIND[g.k]));
        if (g.total > g.items.length) head.appendChild(el('span', 'sb-more', g.total + ' résultats'));
        list.appendChild(head);
        g.items.forEach(function (it) {
          var a = el('a', 'sb-item');
          a.href = it.u; a.id = listId + '-' + links.length; a.setAttribute('role', 'option');
          var ic = el('span', 'sb-ic');
          var part = (it.u.match(/\/cases\/([^/]+)\//) || [])[1];
          ic.innerHTML = it.k === 'c' || it.k === 'h' ? partBadge(it.p || part || '', '')
            : it.k === 'f' ? famBadge(it.fm || 'syndromes', '')
            : icon(it.k === 't' ? 'tag' : it.k === 'b' ? 'blog' : 'file');
          a.appendChild(ic);
          var body = el('span', 'sb-body');
          var t = el('span', 'sb-title'); mark(t, it.l, toks); body.appendChild(t);
          var sub = it.k === 'c' ? [it.c, (it.g || []).slice(0, 3).join(' · ')].filter(Boolean).join(' — ')
            : it.k === 't' ? it.n + ' cas' : (it.c || '');
          if (sub) body.appendChild(el('span', 'sb-sub', sub));
          if (it.k === 'c' && it.t) body.appendChild(el('span', 'sb-teaser', it.t));
          italicizeGerms(body);
          a.appendChild(body);
          if (locked(it)) { var lk = el('span', 'sb-lock'); lk.title = 'Réservé aux abonnés'; lk.innerHTML = icon('lock') + '<span class="sr-only">, réservé aux abonnés</span>'; a.appendChild(lk); a.classList.add('is-locked'); }
          else if (it.fr && (it.k === 'c' || it.k === 'f')) a.appendChild(el('span', 'sb-free', 'Gratuit'));
          list.appendChild(a);
          links.push(a);
        });
      });
      var all = el('a', 'sb-item sb-all');
      all.href = fullUrl(q); all.id = listId + '-' + links.length; all.setAttribute('role', 'option');
      var allIc = el('span', 'sb-ic'); allIc.innerHTML = icon('search'); all.appendChild(allIc);
      var b = el('span', 'sb-body');
      b.appendChild(el('span', 'sb-title', groups.length ? 'Rechercher « ' + q + ' » dans tous les cas' : 'Aucune suggestion — lancer la recherche complète'));
      all.appendChild(b);
      list.appendChild(all);
      links.push(all);
      setActive(groups.length ? 0 : links.length - 1);
      open(true);
    }

    var t = null;
    input.addEventListener('input', function () {
      clearTimeout(t);
      t = setTimeout(function () { load().then(render).catch(function () {}); }, 60);
    });
    input.addEventListener('focus', function () { load().catch(function () {}); if (input.value.trim() && data) render(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (links.length) setActive((active + 1) % links.length); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (links.length) setActive((active - 1 + links.length) % links.length); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        if (links[active]) location.href = links[active].href;
        else if (input.value.trim()) location.href = fullUrl(input.value.trim());
      } else if (e.key === 'Escape') { open(false); input.blur(); }
    });
    document.addEventListener('click', function (e) { if (!root.contains(e.target)) open(false); });
    list.addEventListener('mousemove', function (e) {
      var a = e.target.closest('.sb-item');
      var i = links.indexOf(a);
      if (i !== -1 && i !== active) setActive(i);
    });
  }

  function init() {
    var boxes = document.querySelectorAll('[data-search-box]');
    boxes.forEach(mount);
    document.addEventListener('keydown', function (e) {
      var typing = /input|textarea|select/i.test((document.activeElement || {}).tagName || '');
      if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        var box = Array.prototype.filter.call(document.querySelectorAll('[data-search-box] input'), function (i) { return i.offsetParent !== null; })[0];
        if (box) { e.preventDefault(); box.focus(); box.select(); }
      }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
