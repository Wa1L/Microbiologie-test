/* Cas Cliniques de Microbiologie — Dr Wail NAMOUNE
 * Astro v2 — interactions :
 *  1. Corrigé masqué derrière un bouton repliable
 *  2. Suivi de progression par cas (localStorage)
 *  3. Favoris / cas à revoir (épinglables)
 *  4. Annotations personnelles par cas
 *  5. Série (streak) journalière
 *  6. Recherche avancée (texte intégral, filtres, tags)
 *  7. Statistiques par chapitre — radar + points faibles
 *  9. Thème clair/sombre, menu latéral mobile, coches de progression
 */
import { icon, partBadge } from '../lib/icons.js';
import { CONTACT_EMAIL, contactHref } from '../lib/contact.js';
import { germText } from '../lib/germs.js';

(function () {
  'use strict';

  // préfixe sans « / » final : « » à la racine, « /Cas-Clinique-Microbio » sur GitHub Pages
  var BASE = (document.documentElement.getAttribute('data-base') || '').replace(/\/$/, '');

  /* ------------------------------------------------------------ stockage */
  var LS = { progress: 'ccm_progress_v1', fav: 'ccm_fav_v1', notes: 'ccm_notes_v1', history: 'ccm_history_v1' };
  function read(k) { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function pageKey() { return location.pathname.replace(/\/(index\.html)?$/, '/') || '/'; }
  function isCasePage() { return /\/cas-[\w.-]+\/?$/.test(pageKey()); }

  function fetchJson(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function loadAsset(name) { return fetchJson(BASE + '/data/' + name); }

  function isDone(key) { return !!read(LS.progress)[key]; }
  function isFav(key) { return !!read(LS.fav)[key]; }
  function toggleDone(key) {
    var s = read(LS.progress), h = read(LS.history), t = todayStr();
    if (s[key]) { delete s[key]; if (h[t] > 1) { h[t]--; } else { delete h[t]; } }
    else { s[key] = Date.now(); h[t] = (h[t] || 0) + 1; }
    write(LS.progress, s); write(LS.history, h);
  }
  function toggleFav(key) {
    var s = read(LS.fav);
    if (s[key]) { delete s[key]; } else { s[key] = Date.now(); }
    write(LS.fav, s);
  }

  var toastTimer = null;
  // toast en bas de l'écran ; avec « Annuler » quand une action peut être défaite
  function toast(msg, undo) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = '';
    var t = document.createElement('span'); t.textContent = msg; el.appendChild(t);
    if (undo) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Annuler';
      b.addEventListener('click', function () { undo(); el.classList.remove('show'); });
      el.appendChild(b);
    }
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, undo ? 5000 : 2400);
  }
  window.mcToast = toast;

  function normRel(rel) { return BASE + '/' + rel.replace(/\.md$/, '') + '/'; }

  /* ------------------------------------------------------------ préférences, notes d'auto-évaluation */
  var EXTRA = 'ccm_extra_v1'; // { rating: {cle: 'ok'|'mid'|'ko'}, goal: 3, last: {u, l, ts} }
  function extra() { var x = read(EXTRA); x.rating = x.rating || {}; return x; }
  function saveExtra(x) { write(EXTRA, x); }
  function dailyGoal() { var g = parseInt(extra().goal, 10); return g > 0 && g <= 50 ? g : 3; }
  function setDone(key) {
    if (isDone(key)) return false;
    toggleDone(key);
    document.dispatchEvent(new CustomEvent('ccm:progress'));
    return true;
  }
  function setFav(key, on) {
    if (isFav(key) === !!on) return;
    toggleFav(key);
    document.dispatchEvent(new CustomEvent('ccm:progress'));
  }

  /* ------------------------------------------------------------ révision espacée (1, 3, 7, 14 jours) */
  var DAY = 864e5, STEPS = [1, 3, 7, 14];
  function startOfDay(t) { var d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
  // place un cas dans « À revoir » avec une date de retour ; un « Trouvé » le fait avancer d'un palier
  function scheduleReview(key, rating) {
    var x = extra(); x.rv = x.rv || {};
    var cur = x.rv[key];
    if (rating === 'ok') {
      if (!cur) { saveExtra(x); setFav(key, false); return; }
      var n = cur.n + 1;
      if (n >= STEPS.length) { delete x.rv[key]; saveExtra(x); setFav(key, false); return; }
      x.rv[key] = { n: n, due: startOfDay(Date.now()) + STEPS[n] * DAY };
    } else {
      x.rv[key] = { n: 0, due: startOfDay(Date.now()) + STEPS[0] * DAY };
    }
    saveExtra(x);
    setFav(key, true);
  }
  function dropReview(key) { var x = extra(); if (x.rv && x.rv[key]) { delete x.rv[key]; saveExtra(x); } }
  // cas à revoir aujourd'hui : échéance passée, ou ajoutés à la main sans date
  function dueReviews() {
    var x = extra(), rv = x.rv || {}, fav = read(LS.fav), end = startOfDay(Date.now()) + DAY, out = [];
    Object.keys(fav).forEach(function (k) {
      var it = rv[k];
      if (!it || it.due < end) out.push({ k: k, n: it ? it.n : 0, due: it ? it.due : fav[k] });
    });
    return out.sort(function (a, b) { return a.due - b.due; });
  }
  function nextReviewLabel(key) {
    var it = (extra().rv || {})[key];
    if (!it) return '';
    var d = Math.round((it.due - startOfDay(Date.now())) / DAY);
    return d <= 0 ? "à revoir aujourd'hui" : d === 1 ? 'à revoir demain' : 'à revoir dans ' + d + ' jours';
  }
  window.mcReview = { schedule: scheduleReview, due: dueReviews, label: nextReviewLabel };

  function flipDone(key) {
    toggleDone(key); document.dispatchEvent(new CustomEvent('ccm:progress'));
    toast(isDone(key) ? 'Cas marqué terminé' : 'Cas marqué non terminé', function () { toggleDone(key); document.dispatchEvent(new CustomEvent('ccm:progress')); });
  }
  function flipFav(key) {
    toggleFav(key);
    if (isFav(key)) { var x = extra(); x.rv = x.rv || {}; x.rv[key] = { n: 0, due: startOfDay(Date.now()) + DAY }; saveExtra(x); } else dropReview(key);
    document.dispatchEvent(new CustomEvent('ccm:progress'));
    toast(isFav(key) ? 'Ajouté à « À revoir » — il reviendra demain' : 'Retiré de « À revoir »', function () { toggleFav(key); if (!isFav(key)) dropReview(key); document.dispatchEvent(new CustomEvent('ccm:progress')); });
  }

  /* ------------------------------------------------------------ 1. écran du cas */
  var H3_ICONS = [
    [/^contexte clinique/i, 'stethoscope'], [/^r[ée]sultats?/i, 'flask'], [/^questions?\b/i, 'help'],
    [/^compl[ée]ments/i, 'microscope'], [/^exercice/i, 'note'], [/^traitement/i, 'pill'], [/^diagnostic/i, 'list']
  ];
  var RATINGS = [
    { v: 'ok', ic: 'check-circle', l: 'Trouvé', sub: 'Je maîtrise' },
    { v: 'mid', ic: 'partial', l: 'Partiel', sub: 'À consolider' },
    { v: 'ko', ic: 'x-circle', l: 'Raté', sub: 'À revoir' }
  ];
  var RATING_IC = { ok: 'check-circle', mid: 'partial', ko: 'x-circle' };
  // note globale d'un cas (bloc d'auto-évaluation, barre du bas, notes par question)
  function rateCase(key, v) {
    var x = extra(); x.rating[key] = v; saveExtra(x);
    setDone(key);
    scheduleReview(key, v);
    document.dispatchEvent(new CustomEvent('mc:rated'));
    var nx = document.querySelector('.case-pager a.next');
    if (nx) nx.classList.add('pulse');
  }

  /* ---- réponses par question : repère les questions de l'énoncé et les réponses numérotées du corrigé */
  function numOf(txt) {
    var m = (txt || '').trim().match(/^(?:Q\s*)?(\d{1,2}|[a-hA-H])\s*(?:[.)\-:]|\s:)/);
    if (!m) return 0;
    return /\d/.test(m[1]) ? parseInt(m[1], 10) : m[1].toLowerCase().charCodeAt(0) - 96;
  }
  function findQuestions(nodes) {
    var out = [], seen = {}, loose = [];
    function add(n, el, txt) {
      if (!n) { loose.push({ el: el, text: txt.trim() }); return; }
      if (!seen[n]) { seen[n] = 1; out.push({ n: n, el: el, text: txt.trim() }); }
    }
    nodes.forEach(function (el) {
      var tag = el.tagName;
      if (tag === 'OL') {
        var st = parseInt(el.getAttribute('start') || '1', 10);
        var lis = Array.prototype.slice.call(el.children);
        var mostlyQ = lis.filter(function (li) { return /\?/.test(li.textContent || ''); }).length >= lis.length / 2;
        lis.forEach(function (li, i) { var t = li.textContent || ''; if (/\?/.test(t) || (mostlyQ && t.trim().length > 15)) add(st + i, li, t); });
      } else if (tag === 'UL') {
        Array.prototype.forEach.call(el.children, function (li) { var t = li.textContent || ''; if (/\?/.test(t)) add(numOf(t), li, t.replace(/^\s*Q\s*\d+\s*[:.)-]\s*/i, '')); });
      } else if (/^(P|H3|H4)$/.test(tag)) {
        var t = el.textContent || '';
        if (/\?/.test(t)) add(numOf(t), el, t.replace(/^\s*(?:Q\s*)?(?:\d+|[a-hA-H])\s*[:.)-]\s*/, ''));
      }
    });
    // questions sans numéro (« Interprétation ? » répété) : numérotées dans l'ordre
    if (out.length < 2 && loose.length >= 2) return loose.map(function (q, i) { return { n: i + 1, el: q.el, text: q.text }; });
    return out;
  }
  function findAnswers(nodes) {
    var segs = {}, cur = null, last = 0;
    nodes.forEach(function (el) {
      if (el.classList && (el.classList.contains('self-eval') || el.classList.contains('cg-tabs'))) return;
      if (el.tagName === 'OL' && !cur) {
        var st = parseInt(el.getAttribute('start') || '1', 10);
        if (st === last + 1 || (last === 0 && st === 1)) {
          Array.prototype.forEach.call(el.children, function (li, i) { segs[st + i] = [li]; last = st + i; });
          return;
        }
      }
      var n = /^(P|H3|H4|H5)$/.test(el.tagName) ? numOf(el.textContent) : 0;
      if (n && n > last) { cur = segs[n] = [el]; last = n; return; }
      if (cur) cur.push(el);
    });
    return segs;
  }
  function setupQuestions(article, pre, answerNodes, key) {
    var qs = findQuestions(pre);
    // plusieurs sources possibles (corrigé officiel, compléments) : garder la plus fournie
    var segs = (answerNodes[0] && answerNodes[0].length !== undefined ? answerNodes : [answerNodes]).map(findAnswers).map(function (sg) {
      var len = 0; qs.forEach(function (q) { (sg[q.n] || []).forEach(function (el) { len += (el.textContent || '').trim().length; }); });
      return { sg: sg, len: len };
    }).sort(function (a, b) { return b.len - a.len; })[0].sg;
    var matched = qs.filter(function (q) { return segs[q.n]; });
    if (qs.length < 2 || matched.length < 2 || matched.length < qs.length * 0.5) return false;
    var panel = document.getElementById('q-panel');
    function qr() { var x = extra(); x.qr = x.qr || {}; return x.qr[key] || {}; }
    function setQr(n, v) {
      var x = extra(); x.qr = x.qr || {}; x.qr[key] = x.qr[key] || {}; x.qr[key][n] = v; saveExtra(x);
      var all = matched.every(function (q) { return x.qr[key][q.n]; });
      if (all) {
        var vals = matched.map(function (q) { return x.qr[key][q.n]; });
        var overall = vals.indexOf('ko') !== -1 ? 'ko' : vals.every(function (v2) { return v2 === 'ok'; }) ? 'ok' : 'mid';
        rateCase(key, overall);
        toast('Toutes les questions sont notées : cas évalué « ' + (overall === 'ok' ? 'Trouvé' : overall === 'mid' ? 'Partiel' : 'Raté') + ' »');
      }
      paintQ();
    }
    function block(q) {
      var wrap = document.createElement('div');
      wrap.className = 'qa';
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'qa-btn'; btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML = icon('eye') + '<span>Voir la réponse ' + q.n + '</span>';
      var ans = document.createElement('div');
      ans.className = 'qa-ans'; ans.hidden = true;
      segs[q.n].forEach(function (node) { var c = node.cloneNode(true); if (c.tagName === 'LI') { var d = document.createElement('div'); d.innerHTML = c.innerHTML; c = d; } ans.appendChild(c); });
      var rate = document.createElement('div');
      rate.className = 'qa-rate'; rate.dataset.n = q.n;
      RATINGS.forEach(function (rt) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'qa-r se-' + rt.v; b.dataset.v = rt.v;
        b.innerHTML = icon(rt.ic) + '<span>' + rt.l + '</span>';
        b.addEventListener('click', function () { setQr(q.n, rt.v); });
        rate.appendChild(b);
      });
      ans.appendChild(rate);
      btn.addEventListener('click', function () {
        ans.hidden = !ans.hidden;
        btn.setAttribute('aria-expanded', String(!ans.hidden));
        btn.querySelector('span').textContent = (ans.hidden ? 'Voir la réponse ' : 'Masquer la réponse ') + q.n;
      });
      wrap.appendChild(btn); wrap.appendChild(ans);
      return wrap;
    }
    // panneau (bureau)
    var head = document.createElement('div');
    head.className = 'qp-head';
    head.innerHTML = '<b>Questions</b><span class="qp-prog"></span>';
    panel.appendChild(head);
    qs.forEach(function (q) {
      var it = document.createElement('div');
      it.className = 'qp-item';
      var t = document.createElement('p');
      t.className = 'qp-q';
      t.innerHTML = '<span class="qp-n">' + q.n + '</span>';
      var qt = document.createElement('span'); qt.textContent = q.text.length > 220 ? q.text.slice(0, 220) + '…' : q.text; t.appendChild(qt);
      it.appendChild(t);
      if (segs[q.n]) it.appendChild(block(q));
      panel.appendChild(it);
    });
    panel.hidden = false;
    article.parentNode.classList.add('has-panel');
    // sous chaque question (téléphone, tablette)
    matched.forEach(function (q) { var b = block(q); b.classList.add('qa-inline'); q.el.appendChild(b); });
    function paintQ() {
      var r = qr(), n = 0;
      document.querySelectorAll('.qa-rate').forEach(function (row) {
        var v = r[row.dataset.n];
        row.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === v); });
      });
      matched.forEach(function (q) { if (r[q.n]) n++; });
      head.querySelector('.qp-prog').textContent = n + ' / ' + matched.length + ' notées';
    }
    paintQ();
    return true;
  }

  /* ---- onglets « Corrigé officiel / Corrigé détaillé » quand le cas a une partie « Compléments » */
  function corrigeTabs(body, kindLabel) {
    var kids = Array.prototype.slice.call(body.children);
    var at = -1;
    kids.forEach(function (k, i) { if (at === -1 && /^H[34]$/.test(k.tagName) && /^\s*compl[ée]ments/i.test(k.textContent || '')) at = i; });
    if (at <= 0) return null;
    var p1 = document.createElement('div'), p2 = document.createElement('div');
    p1.className = 'cg-pane'; p2.className = 'cg-pane'; p2.hidden = true;
    kids.slice(0, at).forEach(function (k) { p1.appendChild(k); });
    kids.slice(at + 1).forEach(function (k) { p2.appendChild(k); });
    kids[at].remove();
    var tabs = document.createElement('div');
    tabs.className = 'seg cg-tabs'; tabs.setAttribute('role', 'tablist');
    [[kindLabel, p1], ['Corrigé détaillé', p2]].forEach(function (t, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'tab'); b.textContent = t[0];
      if (!i) { b.classList.add('on'); b.setAttribute('aria-selected', 'true'); }
      b.addEventListener('click', function () {
        tabs.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); x.setAttribute('aria-selected', 'false'); });
        b.classList.add('on'); b.setAttribute('aria-selected', 'true');
        p1.hidden = t[1] !== p1; p2.hidden = t[1] !== p2;
      });
      tabs.appendChild(b);
    });
    body.appendChild(tabs); body.appendChild(p1); body.appendChild(p2);
    return { official: p1, detailed: p2 };
  }

  /* ---- barre du bas (téléphone) */
  function setupCaseBar(key, hasCorrige) {
    var bar = document.getElementById('case-bar');
    if (!bar) return;
    document.body.classList.add('has-case-bar');
    var rate = bar.querySelector('.cb-rate');
    if (!hasCorrige) { rate.hidden = true; return; }
    function paintBar() { var r = extra().rating[key]; rate.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === r); }); }
    rate.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        rateCase(key, b.dataset.v);
        toast('Cas évalué « ' + b.getAttribute('aria-label') + ' » — ' + (nextReviewLabel(key) || 'terminé'));
      });
    });
    document.addEventListener('mc:rated', paintBar);
    paintBar();
  }

  /* tableaux larges : cadre avec fondu à droite (reste à lire) et à gauche (déjà défilé), 1re colonne fixe (CSS) */
  function setupTables(root) {
    var ro = 'ResizeObserver' in window ? new ResizeObserver(function (es) { es.forEach(function (e) { if (e.target._chk) e.target._chk(); }); }) : null;
    root.querySelectorAll('.tbl-x').forEach(function (w) {
      if (w._chk) return;
      if (!w.parentElement.classList.contains('tbl-frame')) {
        var f = document.createElement('div'); f.className = 'tbl-frame';
        w.parentNode.insertBefore(f, w); f.appendChild(w);
      }
      var frame = w.parentElement;
      w._chk = function () {
        var over = w.scrollWidth > w.clientWidth + 4;
        frame.classList.toggle('scrolls', over);
        frame.classList.toggle('more-r', over && w.scrollLeft + w.clientWidth < w.scrollWidth - 4);
        frame.classList.toggle('more-l', over && w.scrollLeft > 4);
        var fc = w.querySelector('tr > :first-child');
        frame.style.setProperty('--first-col', (fc && getComputedStyle(fc).position === 'sticky' ? fc.offsetWidth : 0) + 'px');
      };
      w.addEventListener('scroll', w._chk, { passive: true });
      if (ro) { ro.observe(w); var t = w.querySelector('table'); if (t) ro.observe(t); }
      else addEventListener('resize', w._chk);
      w._chk();
    });
  }
  /* fiches : petits tableaux défilables ; tableaux d'espèces en fiches empilées sur téléphone */
  function setupFicheTables() {
    var sheet = document.querySelector('.fiche-sheet');
    if (!sheet) return;
    sheet.querySelectorAll('table.mt').forEach(function (t) {
      if (t.parentElement.classList.contains('tbl-x')) return;
      var w = document.createElement('div'); w.className = 'tbl-x';
      t.parentNode.insertBefore(w, t); w.appendChild(t);
    });
    sheet.querySelectorAll('table.sp').forEach(function (t) {
      var rows = t.rows; if (!rows.length) return;
      var heads = Array.prototype.map.call(rows[0].cells, function (c) { return (c.textContent || '').replace(/\s+/g, ' ').trim(); });
      if (!rows[0].querySelector('th')) return;
      rows[0].classList.add('sp-head');
      for (var r = 1; r < rows.length; r++) {
        var col = 0;
        Array.prototype.forEach.call(rows[r].cells, function (c) {
          var h = heads[col] || ''; col += c.colSpan || 1;
          c.setAttribute('data-l', h);
          var txt = (c.textContent || '').trim();
          if (txt.length > 34 || /int[ée]r[êe]t|clinique|pathologie|remarque/i.test(h)) c.classList.add('sp-long');
          if (!txt || txt === '–' || txt === '-') c.classList.add('sp-nil');
        });
      }
      t.classList.add('sp-cards');
    });
    setupTables(sheet);
  }

  function setupCase() {
    var article = document.querySelector('.case-content');
    if (!article || !isCasePage()) return;
    var key = pageKey();
    setupTables(article);
    article.querySelectorAll('h3').forEach(function (h3) {
      var txt = (h3.textContent || '').trim();
      for (var i = 0; i < H3_ICONS.length; i++) {
        if (H3_ICONS[i][0].test(txt)) { h3.classList.add('case-h3'); h3.insertAdjacentHTML('afterbegin', '<span class="h3-ic">' + icon(H3_ICONS[i][1]) + '</span>'); break; }
      }
    });
    if (article.querySelector('details.corrige')) return;
    var kids = Array.prototype.slice.call(article.children);
    var idx = -1;
    for (var i = 0; i < kids.length; i++) {
      if (/^H[2-4]$/.test(kids[i].tagName) && /corrig/i.test(kids[i].textContent || '')) { idx = i; break; }
    }
    setupCaseBar(key, idx !== -1);
    if (idx === -1) return;
    var kind = article.getAttribute('data-kind') || '';
    var kindLabel = kind === 'proposé' ? 'Corrigé proposé' : 'Corrigé officiel';
    var details = document.createElement('details');
    details.className = 'corrige';
    var summary = document.createElement('summary');
    summary.className = 'corrige-summary';
    summary.innerHTML = '<span class="corrige-icon">' + icon('cases') + '</span>' +
      '<span class="corrige-text"><span class="corrige-label">Afficher le corrigé</span>' + (kind ? '<span class="cg-kind">' + (kind === 'proposé' ? 'proposé par l\'auteur' : 'officiel') + '</span>' : '') +
      '<span class="corrige-hint">Répondez d\'abord aux questions, puis vérifiez<span class="kbd-only"> · touche <kbd>C</kbd></span></span></span>' +
      '<span class="corrige-arrow">' + icon('chevron') + '</span>';
    var body = document.createElement('div');
    body.className = 'corrige-body';
    details.appendChild(summary);
    details.appendChild(body);
    var moved = kids.slice(idx);
    moved[0].parentNode.insertBefore(details, moved[0]);
    moved.forEach(function (el) { body.appendChild(el); });
    var pre = kids.slice(0, idx);
    var panes = corrigeTabs(body, kindLabel);
    var list = function (el) { return Array.prototype.slice.call(el.children); };
    setupQuestions(article, pre, panes ? [list(panes.official), list(panes.detailed)] : [list(body)], key);

    // auto-évaluation à la fin du corrigé
    var ev = document.createElement('div');
    ev.className = 'self-eval';
    ev.innerHTML = '<div class="se-q">Comment s\'est passé ce cas ?</div><div class="se-row"></div>' +
      '<div class="se-note"></div>';
    var row = ev.querySelector('.se-row'), note = ev.querySelector('.se-note');
    function paint() {
      var r = extra().rating[key];
      row.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === r); });
      var when = nextReviewLabel(key);
      note.textContent = r ? (r === 'ok' ? 'Bravo ! Cas terminé.' + (when ? ' Prochaine révision : ' + when.replace('à revoir ', '') + '.' : '') : 'Cas terminé — ' + (when || 'ajouté à « À revoir »') + '.') : '';
    }
    RATINGS.forEach(function (r) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'se-btn se-' + r.v; b.dataset.v = r.v;
      b.innerHTML = '<span class="se-ic">' + icon(r.ic) + '</span><b>' + r.l + '</b><small>' + r.sub + '</small>';
      b.addEventListener('click', function () { rateCase(key, r.v); });
      row.appendChild(b);
    });
    body.appendChild(ev);
    paint();
    document.addEventListener('mc:rated', paint);

    details.addEventListener('toggle', function () {
      body.classList.toggle('corrige-reveal', details.open);
      summary.querySelector('.corrige-label').textContent = details.open ? 'Masquer le corrigé' : 'Afficher le corrigé';
    });

    // barre de lecture
    var bar = document.createElement('div');
    bar.className = 'read-bar';
    document.body.appendChild(bar);
    function onScroll() {
      var h = document.documentElement.scrollHeight - innerHeight;
      bar.style.width = (h > 0 ? Math.min(100, scrollY / h * 100) : 0) + '%';
    }
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    // raccourcis clavier
    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey || /input|textarea|select/i.test((document.activeElement || {}).tagName || '')) return;
      var k = e.key.toLowerCase();
      if (k === 'c') { details.open = !details.open; if (details.open) details.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); }
      else if (k === 'arrowright' || k === 'n') { var n = document.querySelector('.case-pager a.next'); if (n) location.href = n.href; }
      else if (k === 'arrowleft' || k === 'p') { var p = document.querySelector('.case-pager a:not(.next)'); if (p) location.href = p.href; }
      else if (k === 'd') { flipDone(key); }
      else if (k === 'f') { flipFav(key); }
    });

    // mémoriser le dernier cas ouvert (bouton « Reprendre »)
    var h1 = document.querySelector('.case-h1');
    var x = extra();
    x.last = { u: key, l: h1 ? h1.textContent.trim() : '', c: (document.querySelector('.case-meta .chip.plain') || {}).textContent || '', ts: Date.now() };
    saveExtra(x);
  }

  /* ------------------------------------------------------------ 2. barre d'actions du cas + notes */
  function addCaseToolbar() {
    var wrapAnchor = document.getElementById('case-actions');
    if (!wrapAnchor || wrapAnchor.dataset.ready === '1') return;
    wrapAnchor.dataset.ready = '1';
    var key = pageKey();

    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'btn';
    btn.title = 'Raccourci : D';
    var fav = document.createElement('button');
    fav.type = 'button'; fav.className = 'btn'; fav.title = 'Ajouter à « À revoir » — raccourci : F';
    var help = document.createElement('span');
    help.className = 'kbd-help';
    help.innerHTML = '<kbd>←</kbd><kbd>→</kbd> naviguer · <kbd>C</kbd> corrigé · <kbd>D</kbd> terminé · <kbd>F</kbd> à revoir' + (document.querySelector('.hl-tool') ? ' · <kbd>H</kbd> surligner' : '');

    function render() {
      var done = isDone(key), pinned = isFav(key);
      btn.classList.toggle('done-state', done);
      btn.innerHTML = done ? icon('check-circle') + ' Terminé' : icon('circle') + ' Marquer terminé';
      fav.classList.toggle('fav-active', pinned);
      fav.innerHTML = icon('bookmark') + (pinned ? ' À revoir' : ' Ajouter à « À revoir »');
    }
    btn.addEventListener('click', function () { flipDone(key); });
    fav.addEventListener('click', function () { flipFav(key); });
    document.addEventListener('ccm:progress', render);

    wrapAnchor.appendChild(btn);
    wrapAnchor.appendChild(fav);
    wrapAnchor.appendChild(help);
    render();

    // annotations
    var notes = read(LS.notes);
    var saved = notes[key] ? notes[key].text || '' : '';
    var box = document.createElement('details');
    box.className = 'notes-box';
    if (saved) box.open = true;
    var summary = document.createElement('summary');
    summary.className = 'notes-summary';
    summary.innerHTML = icon('note') + '<span>Mes annotations</span>' +
      '<span class="notes-count">' + (saved ? 'notes enregistrées' : 'aucune note') + '</span>';
    var body = document.createElement('div');
    body.className = 'notes-body';
    var ta = document.createElement('textarea');
    ta.className = 'notes-area';
    ta.placeholder = 'Vos remarques, points à retenir, pièges de ce cas… (enregistré automatiquement)';
    ta.value = saved;
    var status = document.createElement('span');
    status.className = 'notes-status';
    status.textContent = saved ? 'Enregistré' : '';
    body.appendChild(ta); body.appendChild(status);
    box.appendChild(summary); box.appendChild(body);
    var pager = document.querySelector('.case-pager');
    if (pager) pager.parentNode.insertBefore(box, pager);
    else wrapAnchor.parentNode.insertBefore(box, wrapAnchor.nextSibling);

    var timer = null;
    ta.addEventListener('input', function () {
      status.textContent = 'Enregistrement…';
      clearTimeout(timer);
      timer = setTimeout(function () {
        var n = read(LS.notes), txt = ta.value;
        if (txt.trim()) { n[key] = { text: txt, ts: Date.now() }; } else { delete n[key]; }
        write(LS.notes, n);
        status.textContent = txt.trim() ? 'Enregistré' : '';
        summary.querySelector('.notes-count').textContent = txt.trim() ? 'notes enregistrées' : 'aucune note';
      }, 600);
    });
  }

  /* ------------------------------------------------------------ 5. série, objectif du jour, badges */
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function streakStats() {
    var h = read(LS.history), today = todayStr(), cur = 0, d = new Date();
    if (!h[today]) d.setDate(d.getDate() - 1);
    for (;;) {
      var k = dayKey(d);
      if (h[k]) { cur++; d.setDate(d.getDate() - 1); } else { break; }
    }
    var dates = Object.keys(h).filter(function (k) { return h[k] > 0; }).sort();
    var best = 0, run = 0, prev = null;
    dates.forEach(function (k) {
      if (prev) {
        var a = new Date(prev + 'T00:00:00'); a.setDate(a.getDate() + 1);
        run = (dayKey(a) === k) ? run + 1 : 1;
      } else { run = 1; }
      if (run > best) best = run;
      prev = k;
    });
    var total = Object.keys(read(LS.progress)).filter(function (k) { return k.indexOf('/cases/') !== -1; }).length;
    var week = 0;
    for (var i = 0; i < 7; i++) { var w = new Date(); w.setDate(w.getDate() - i); week += h[dayKey(w)] || 0; }
    return { current: cur, best: Math.max(best, cur), today: h[today] || 0, total: total, week: week,
      activeDays: dates.length, history: h, alive: !!h[today] };
  }

  function ring(pct, inner, big) {
    pct = Math.max(0, Math.min(100, Math.round(pct)));
    return '<div class="ring' + (big ? ' big' : '') + (pct >= 100 ? ' full' : '') + '" style="--p:' + pct + '"><span>' + inner + '</span></div>';
  }

  var BADGES = [
    { id: 'first', ic: 'sprout', l: 'Premier cas', test: function (s) { return s.total >= 1; } },
    { id: 'ten', ic: 'cases', l: '10 cas', test: function (s) { return s.total >= 10; } },
    { id: 'fifty', ic: 'fiches', l: '50 cas', test: function (s) { return s.total >= 50; } },
    { id: 'hundred', ic: 'medal', l: '100 cas', test: function (s) { return s.total >= 100; } },
    { id: 'half', ic: 'trophy', l: 'Moitié du programme', test: function (s, t) { return t && s.total >= t / 2; } },
    { id: 's3', ic: 'flame', l: '3 jours d\'affilée', test: function (s) { return s.best >= 3; } },
    { id: 's7', ic: 'zap', l: '7 jours d\'affilée', test: function (s) { return s.best >= 7; } },
    { id: 's30', ic: 'crown', l: '30 jours d\'affilée', test: function (s) { return s.best >= 30; } },
    { id: 'goal', ic: 'target', l: 'Objectif du jour atteint', test: function (s) { return s.today >= dailyGoal(); } }
  ];

  function heatmap(h) {
    // 18 semaines, colonnes = semaines (lundi en haut)
    var weeks = 18, end = new Date(), start = new Date();
    var dow = (end.getDay() + 6) % 7;
    start.setDate(end.getDate() - dow - (weeks - 1) * 7);
    var max = 1;
    Object.keys(h).forEach(function (k) { if (h[k] > max) max = h[k]; });
    var cols = '', months = '', lastM = -1;
    for (var w = 0; w < weeks; w++) {
      var col = '';
      for (var d = 0; d < 7; d++) {
        var day = new Date(start); day.setDate(start.getDate() + w * 7 + d);
        if (d === 0 && day.getMonth() !== lastM) {
          lastM = day.getMonth();
          months += '<span style="grid-column:' + (w + 1) + '">' + day.toLocaleDateString('fr-FR', { month: 'short' }) + '</span>';
        }
        if (day > end) { col += '<i class="hm-cell hm-future"></i>'; continue; }
        var k = dayKey(day), v = h[k] || 0;
        var lvl = v === 0 ? 0 : v >= max * 0.75 ? 4 : v >= max * 0.5 ? 3 : v >= max * 0.25 ? 2 : 1;
        col += '<i class="hm-cell hm-' + lvl + '" title="' + day.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + ' : ' + v + ' cas"></i>';
      }
      cols += '<div class="hm-col">' + col + '</div>';
    }
    return '<div class="hm"><div class="hm-months" style="grid-template-columns:repeat(' + weeks + ',1fr)">' + months + '</div>' +
      '<div class="hm-grid">' + cols + '</div>' +
      '<div class="hm-legend">Moins <i class="hm-cell hm-0"></i><i class="hm-cell hm-1"></i><i class="hm-cell hm-2"></i><i class="hm-cell hm-3"></i><i class="hm-cell hm-4"></i> Plus</div></div>';
  }

  function streakMsg(st, goal) {
    if (st.today >= goal) return 'Objectif du jour atteint. Revenez demain pour prolonger la série.';
    if (st.current >= 1 && !st.alive) return 'Faites un cas aujourd\'hui pour ne pas perdre votre série de ' + st.current + ' jour' + (st.current > 1 ? 's' : '') + ' !';
    if (st.today > 0) return 'Encore ' + (goal - st.today) + ' cas pour atteindre l\'objectif du jour.';
    return 'Faites un cas aujourd\'hui pour démarrer une série.';
  }

  function renderStreakWidgets() {
    var st = streakStats(), goal = dailyGoal();
    // carte de la barre latérale
    var sk = document.getElementById('sc-streak');
    if (sk) {
      sk.textContent = st.current + ' jour' + (st.current > 1 ? 's' : '');
      var fl = document.getElementById('sc-flame');
      if (fl) fl.classList.toggle('off', !st.alive);
      var g = document.getElementById('sc-goal');
      if (g) { g.innerHTML = ring(st.today / goal * 100, st.today + '/' + goal); g.title = 'Objectif du jour : ' + st.today + ' / ' + goal + ' cas'; }
    }
    var el = document.getElementById('streak-inline');
    if (!el) return;
    var total = parseInt(document.body.getAttribute('data-total-cases') || '0', 10);
    var opts = [1, 3, 5, 10].map(function (n) { return '<option value="' + n + '"' + (n === goal ? ' selected' : '') + '>' + n + ' cas / jour</option>'; }).join('');
    el.innerHTML =
      '<div class="dash-top">' +
        '<div class="dash-card dc-streak' + (st.alive ? ' alive' : '') + '">' +
          '<div class="dc-flame">' + icon(st.current ? 'flame' : 'sleep') + '</div>' +
          '<div><div class="dc-big">' + st.current + '<small> jour' + (st.current > 1 ? 's' : '') + '</small></div>' +
          '<div class="dc-label">Série en cours · record ' + st.best + '</div>' +
          '<div class="dc-msg">' + streakMsg(st, goal) + '</div></div>' +
        '</div>' +
        '<div class="dash-card dc-goal">' + ring(st.today / goal * 100, st.today + '<small>/ ' + goal + ' cas</small>', true) +
          '<div><div class="dc-label">Objectif du jour</div>' +
          '<select class="app-select dc-goal-sel" id="goal-sel" aria-label="Objectif du jour">' + opts + '</select></div>' +
        '</div>' +
        '<div class="dash-card dc-nums">' +
          '<div><b>' + st.total + '</b><span>cas terminé' + (st.total > 1 ? 's' : '') + (total ? ' sur ' + total : '') + '</span></div>' +
          '<div><b>' + st.week + '</b><span>cette semaine</span></div>' +
          '<div><b>' + st.activeDays + '</b><span>' + (st.activeDays > 1 ? 'jours actifs' : 'jour actif') + '</span></div>' +
          '<div><b>' + (total ? Math.round(st.total / total * 100) : 0) + ' %</b><span>du programme</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="app-panel"><div class="panel-head"><h3>Activité</h3><span class="chip plain">18 dernières semaines</span></div>' + heatmap(st.history) + '</div>' +
      '<div class="app-panel"><div class="panel-head"><h3>Badges</h3></div><div class="badges">' +
        BADGES.map(function (b) { var ok = b.test(st, total); return '<div class="badge' + (ok ? ' got' : '') + '" title="' + (ok ? 'Obtenu' : 'À débloquer') + '">' + '<span>' + icon(b.ic) + '</span>' + b.l + '</div>'; }).join('') +
      '</div></div>';
    var sel = document.getElementById('goal-sel');
    if (sel) sel.addEventListener('change', function () { var x = extra(); x.goal = parseInt(sel.value, 10); saveExtra(x); renderStreakWidgets(); });
  }

  /* ------------------------------------------------------------ 6/9. coches + barres */
  function keyMatches(storeObj, full) {
    var keys = Object.keys(storeObj);
    for (var i = 0; i < keys.length; i++) { if (keys[i].slice(-full.length) === full) return true; }
    return false;
  }

  function markTiles() {
    var doneKeys = Object.keys(read(LS.progress)), favKeys = Object.keys(read(LS.fav));
    document.querySelectorAll('.case-tile[data-case]').forEach(function (a) {
      var key = a.getAttribute('data-case') || '';
      var done = keyMatches(read(LS.progress), key), fav = keyMatches(read(LS.fav), key);
      var st = a.querySelector('.ct-status');
      if (st) st.innerHTML = (fav ? '<span class="s-fav" title="À revoir">' + icon('bookmark') + '<span class="sr-only">, à revoir</span></span>' : '') + (done ? '<span class="s-done" title="Terminé">' + icon('check-circle') + '<span class="sr-only">, terminé</span></span>' : '');
      a.classList.toggle('tile-done', done);
    });
    document.querySelectorAll('.nav-link[href]').forEach(function (a) { /* réservé futur */ });
  }

  function updateBars() {
    var s = read(LS.progress);
    document.querySelectorAll('.part-card[data-part]').forEach(function (card) {
      var slug = card.getAttribute('data-part');
      var total = parseInt(card.getAttribute('data-total') || '0', 10);
      var done = 0;
      Object.keys(s).forEach(function (k) { if (k.indexOf('/cases/' + slug + '/') !== -1) done++; });
      done = Math.min(done, total);
      var bar = card.querySelector('.progress-bar'), txt = card.querySelector('.progress-text');
      var pct = total ? Math.round((done / total) * 100) : 0;
      if (bar) bar.style.width = pct + '%';
      if (txt) txt.textContent = done + '/' + total + ' cas terminé' + (done > 1 ? 's' : '') + ' (' + pct + ' %)';
    });
    // barre latérale globale
    var fill = document.getElementById('sp-fill'), pctEl = document.getElementById('sp-pct');
    var grand = document.body.getAttribute('data-total-cases');
    if (fill && grand) {
      var d = 0;
      Object.keys(s).forEach(function (k) { if (k.indexOf('/cases/') !== -1) d++; });
      var pct = Math.min(100, Math.round(d / parseInt(grand, 10) * 100));
      fill.style.width = pct + '%';
      if (pctEl) pctEl.textContent = d + ' / ' + grand + ' (' + pct + ' %)';
    }
  }

  function refreshProgress() { markTiles(); updateBars(); renderStreakWidgets(); }
  document.addEventListener('ccm:progress', function () { refreshProgress(); });

  /* ------------------------------------------------------------ 7. radar (SVG pur) */
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function emptyState(ic, text, href, cta) {
    return '<div class="empty"><span class="ic-wrap">' + icon(ic) + '</span><p>' + esc(text) + '</p>' +
      (href ? '<a class="btn btn-sm" href="' + esc(href) + '">' + esc(cta) + '</a>' : '') + '</div>';
  }
  function shortLabel(s, max) {
    s = s.replace(/\s+/g, ' ').trim().replace(/^Cas cliniques?\s+/i, '').replace(/^Infections?\s+/i, 'Inf. ');
    if (s.length <= max) return s;
    var cut = s.slice(0, max - 1), sp = cut.lastIndexOf(' ');
    if (sp > 4) cut = cut.slice(0, sp);
    return cut + '…';
  }
  function radarSVG(size, labels, values) {
    var cx = size / 2, cy = size / 2 + 8, R = size / 2 - 40, n = labels.length;
    function pt(i, r) { var a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }
    var out = '';
    for (var g = 1; g <= 4; g++) {
      var pts = [];
      for (var i = 0; i < n; i++) { var p = pt(i, R * g / 4); pts.push(p[0].toFixed(1) + ',' + p[1].toFixed(1)); }
      out += '<polygon points="' + pts.join(' ') + '" class="radar-ring"/>';
    }
    for (var i = 0; i < n; i++) {
      var p2 = pt(i, R);
      out += '<line x1="' + cx + '" y1="' + cy + '" x2="' + p2[0].toFixed(1) + '" y2="' + p2[1].toFixed(1) + '" class="radar-axis"/>';
    }
    var vpts = [];
    for (var i = 0; i < n; i++) {
      var v = Math.max(3, values[i]), p3 = pt(i, R * v / 100);
      vpts.push(p3[0].toFixed(1) + ',' + p3[1].toFixed(1));
    }
    out += '<polygon points="' + vpts.join(' ') + '" class="radar-area"/>';
    for (var i = 0; i < n; i++) {
      var p4 = pt(i, R + 14);
      var anchor = Math.abs(p4[0] - cx) < 12 ? 'middle' : (p4[0] > cx ? 'start' : 'end');
      var dy = p4[1] < cy ? -2 : (p4[1] > cy + 6 ? 8 : 3);
      out += '<text x="' + p4[0].toFixed(1) + '" y="' + (p4[1] + dy).toFixed(1) + '" text-anchor="' + anchor + '" class="radar-label">' + esc(shortLabel(labels[i], 22)) + '</text>';
    }
    return '<svg class="radar" viewBox="-76 -14 ' + (size + 152) + ' ' + (size + 36) + '">' + out + '</svg>';
  }

  /* ------------------------------------------------------------ 8. page « Mes progrès » */
  function renderProgressPage() {
    var app = document.getElementById('progress-app');
    if (!app || app.dataset.ready === '1') return;
    app.dataset.ready = '1';
    loadAsset('cases.json').then(build).catch(function (e) {
      console.error(e); app.innerHTML = '<p class="mc-problem" role="alert">Impossible d\'afficher vos progrès pour le moment. Réessayez plus tard. Si le problème continue, écrivez-nous à <a href="' + contactHref('Mes progrès') + '">' + CONTACT_EMAIL + '</a>.</p>';
    });

    function build(data) {
      var favStore = read(LS.fav), progStore = read(LS.progress);
      var doneCases = 0, favCount = 0, html = '';

      /* reprendre */
      var ex = extra(), order = [];
      data.parts.forEach(function (p) { p.sections.forEach(function (sec) { sec.cases.forEach(function (c) { order.push({ c: c, p: p, sec: sec }); }); }); });
      function labelOf(rel) {
        var name = rel.replace(/^.*\//, '').replace(/\.md$/, '');
        var mm = name.match(/^cas-(\d+)-(\d+)$/);
        return mm ? 'Cas ' + mm[1] + '.' + parseInt(mm[2], 10) : name;
      }
      var nextTodo = null;
      for (var oi = 0; oi < order.length; oi++) { if (!keyMatches(progStore, normRel(order[oi].c))) { nextTodo = order[oi]; break; } }
      html += '<div class="app-panel exam-panel"><div class="panel-head"><h3>' + icon('calendar-clock') + ' Date de l\'examen</h3></div><div id="exam-box">' + examWidget(order.length) + '</div></div>';
      html += '<div class="resume-row">';
      if (ex.last && ex.last.u) {
        html += '<a class="resume-card main" href="' + esc(ex.last.u) + '"><span class="rc-k">Reprendre</span><b>' + esc(ex.last.l || 'Dernier cas') + '</b>' +
          '<span class="rc-sub">' + esc(ex.last.c || '') + '</span><span class="rc-go">Continuer →</span></a>';
      }
      if (nextTodo) {
        html += '<a class="resume-card alt" href="' + normRel(nextTodo.c) + '"><span class="rc-k">Prochain cas non fait</span><b>' + esc(labelOf(nextTodo.c)) + '</b>' +
          '<span class="rc-sub">' + esc(nextTodo.sec.title) + '</span><span class="rc-go">Commencer →</span></a>';
      }
      html += '</div>';

      /* à revoir */
      var favHtml = [], RCLS = { ok: 'st-ok', mid: 'st-mid', ko: 'st-ko' };
      var rvs = ex.rv || {};
      function dueOf(k) { return rvs[k] ? rvs[k].due : favStore[k]; }
      Object.keys(favStore).sort(function (a, b) { return dueOf(a) - dueOf(b); }).forEach(function (k) {
        var hit = null;
        order.forEach(function (o) { var u = normRel(o.c); if (k.slice(-u.length) === u) hit = o; });
        if (!hit) return;
        favCount++;
        var r = ex.rating[k];
        favHtml.push('<a class="result-item" href="' + normRel(hit.c) + '"><div class="ri-head"><span class="' + (r ? RCLS[r] : 'st-mid') + '">' + icon(r ? RATING_IC[r] : 'bookmark') + '</span> ' + esc(labelOf(hit.c)) +
          '<span class="rv-when' + (/aujourd/.test(nextReviewLabel(k) || 'aujourd') ? ' due' : '') + '">' + esc(nextReviewLabel(k) || 'à revoir aujourd\'hui') + '</span>' +
          '<span class="chip plain" style="margin-left:auto">' + esc(hit.sec.title) + '</span></div></a>');
      });
      var firstChap = data.parts[0] && data.parts[0].sections[0];
      html += '<div class="app-panel" id="revoir"><div class="panel-head"><h3>À revoir</h3><span class="chip plain">' + dueReviews().length + ' aujourd\'hui · ' + favCount + ' au total</span></div>' +
        '<p class="muted">Révision espacée : un cas noté « Partiel » ou « Raté » revient après 1, 3, 7 puis 14 jours ; chaque « Trouvé » le fait avancer d\'un palier.</p>' +
        (favHtml.length ? favHtml.join('') : emptyState('bookmark', 'Rien à revoir — commencez par le chapitre 1.', firstChap ? BASE + '/cases/' + data.parts[0].slug + '/' + firstChap.slug + '/' : BASE + '/cases/', 'Ouvrir le chapitre 1')) + '</div>';

      /* annotations */
      var notesStore = read(LS.notes);
      var noteKeys = Object.keys(notesStore).sort(function (a, b) { return (notesStore[b].ts || 0) - (notesStore[a].ts || 0); });
      var notesHtml = [];
      noteKeys.forEach(function (k) {
        var item = notesStore[k];
        if (!item || !item.text) return;
        var name = k.replace(/\/$/, '').split('/').pop() || k;
        var mm = name.match(/^cas-(\d+)-(\d+)$/);
        var label = mm ? 'Cas ' + mm[1] + '.' + parseInt(mm[2], 10) : name;
        notesHtml.push('<a class="result-item" href="' + k + '"><div class="ri-head">' + icon('note') + ' ' + esc(label) + '</div>' +
          '<div class="ri-snip">' + esc(String(item.text).slice(0, 160)) + (String(item.text).length > 160 ? '…' : '') + '</div></a>');
      });
      html += '<div class="app-panel"><div class="panel-head"><h3>Mes annotations</h3><span class="chip plain">' + notesHtml.length + '</span></div>' +
        (notesHtml.length ? notesHtml.join('') : emptyState('note', 'Aucune annotation pour l\'instant — ajoutez-en depuis n\'importe quel cas.', (ex.last && ex.last.u) || BASE + '/cases/', (ex.last && ex.last.u) ? 'Reprendre mon dernier cas' : 'Ouvrir les cas')) + '</div>';

      /* stats par partie + radar + points faibles */
      var doneKeys = Object.keys(progStore);
      var weak = [];
      data.parts.forEach(function (p) {
        var labels = [], values = [];
        p.sections.forEach(function (sec) {
          var total = sec.cases.length, done = 0, pinned = 0;
          sec.cases.forEach(function (c) {
            var url = BASE + '/' + c.replace(/\.md$/, '') + '/';
            var hit = null;
            doneKeys.forEach(function (k) { if (k.slice(-url.length) === url) hit = k; });
            if (hit) done++;
          });
          // épinglés
          Object.keys(favStore).forEach(function (k) {
            sec.cases.forEach(function (c) {
              var url = BASE + '/' + c.replace(/\.md$/, '') + '/';
              if (k.slice(-url.length) === url) pinned++;
            });
          });
          var pct = total ? Math.round(done / total * 100) : 0;
          labels.push(sec.title); values.push(pct);
          weak.push({ part: p, sec: sec, total: total, done: done, pinned: pinned, pct: pct });
        });
        if (labels.length >= 3) {
          html += '<div class="stats-grid"><div class="radar-card"><div class="panel-head">' + partBadge(p.slug, 'sm') + '<h3>' + esc(p.title) + '</h3></div>' +
            '<div class="rc-sub">Taux de complétion par chapitre</div>' +
            radarSVG(300, labels, values) + '</div></div>';
        } else if (labels.length) {
          // moins de 3 chapitres : un radar n'a pas de sens, une barre par chapitre suffit
          html += '<div class="app-panel"><div class="panel-head">' + partBadge(p.slug, 'sm') + '<h3>' + esc(p.title) + '</h3></div>' +
            labels.map(function (l, i) {
              return '<div class="pbar-row"><span>' + esc(l) + '</span><span class="pbar"><i style="width:' + values[i] + '%"></i></span><b>' + values[i] + ' %</b></div>';
            }).join('') + '</div>';
        }
      });

      weak.sort(function (a, b) {
        var sa = (100 - a.pct) + a.pinned * 15, sb = (100 - b.pct) + b.pinned * 15;
        return sb - sa;
      });
      var weakHtml = weak.slice(0, 8).map(function (w, i) {
        var score = Math.max(4, Math.min(100, Math.round((100 - w.pct) * 0.8 + w.pinned * 12)));
        var color = score > 66 ? 'var(--bad)' : score > 38 ? 'var(--warn)' : 'var(--ok)';
        return '<li class="weak-item"><span class="wi-rank" style="background:' + color + '">' + (i + 1) + '</span>' +
          '<span style="min-width:0;flex:1">' + esc(w.sec.title) + ' <span style="color:var(--text-3);font-weight:600">· ' + esc(w.part.title) + '</span></span>' +
          '<span class="wi-bar-track"><span class="wi-bar" style="width:' + score + '%;background:' + color + '"></span></span>' +
          '<span class="wi-val">' + w.done + '/' + w.total + ' · ' + w.pinned + ' à revoir</span></li>';
      }).join('');
      html += '<div class="app-panel"><div class="panel-head"><h3>Vos points faibles</h3></div>' +
        '<p class="muted">Chapitres classés par cas restants et cas à revoir.</p>' +
        '<ul class="weak-list">' + weakHtml + '</ul></div>';

      html += '<div class="app-panel" id="weak-germs"><div class="panel-head"><h3>Points faibles par germe</h3></div>' +
        '<p class="muted">D\'après vos notes « Partiel » et « Raté ».</p><div class="wg-list">…</div></div>';

      app.innerHTML = html;
      var eb = document.getElementById('exam-box');
      (function rerender() { bindExam(eb, function () { eb.innerHTML = examWidget(order.length); rerender(); }); })();

      // points faibles par germe (métadonnées publiques des cas)
      caseMetaData().then(function (meta) {
        var by = {};
        Object.keys(ex.rating).forEach(function (k) {
          var m = meta[stemOf(k)]; if (!m || !m.g) return;
          var g = by[m.g] = by[m.g] || { g: m.g, ok: 0, mid: 0, ko: 0 };
          g[ex.rating[k]] = (g[ex.rating[k]] || 0) + 1;
        });
        var list = Object.keys(by).map(function (k) { var g = by[k]; g.n = g.ok + g.mid + g.ko; g.score = (2 * g.ko + g.mid) / (2 * g.n); return g; })
          .filter(function (g) { return g.mid + g.ko > 0; })
          .sort(function (a, b) { return b.score - a.score || (b.ko + b.mid) - (a.ko + a.mid); }).slice(0, 8);
        var box = document.querySelector('#weak-germs .wg-list');
        if (!box) return;
        if (!list.length) { box.innerHTML = emptyState('target', 'Aucun point faible repéré — notez vos cas après le corrigé pour les voir apparaître ici.', '', ''); return; }
        box.innerHTML = list.map(function (g) {
          var pct = Math.round(g.score * 100);
          return '<a class="wg-row" href="' + BASE + '/cases/?germ=' + encodeURIComponent(g.g) + '"><span class="wg-name">' + germText(g.g) + '</span>' +
            '<span class="wg-bar"><i style="width:' + Math.max(6, pct) + '%"></i></span>' +
            '<span class="wg-n"><b class="st-ko">' + g.ko + ' raté' + (g.ko > 1 ? 's' : '') + '</b> · <b class="st-mid">' + g.mid + ' partiel' + (g.mid > 1 ? 's' : '') + '</b> · ' + g.ok + ' trouvé' + (g.ok > 1 ? 's' : '') + '</span></a>';
        }).join('');
      });
    }
  }

  /* ------------------------------------------------------------ 9. recherche */
  function normText(s) {
    var out = {};
    s = s.toLowerCase();
    s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return s;
  }
  function renderSearchPage() {
    var app = document.getElementById('search-app');
    if (!app || app.dataset.ready === '1') return;
    app.dataset.ready = '1';
    var hasPlan = false;
    try {
      var mp = JSON.parse(localStorage.getItem('mc_plans') || 'null');
      var logged = !!localStorage.getItem('sb-zgzsfavsphyslorcfbhh-auth-token');
      // invité : pas d'appel (403) ; connecté : on essaie sauf si l'on sait qu'il n'a aucune formule
      hasPlan = logged && !(mp && mp.until > Date.now() && !mp.p.length);
    } catch (e) {}
    var full = hasPlan ? loadAsset('search-index.json') : Promise.reject(new Error('guest'));
    full.then(function (d) { build(d, false); }).catch(function () {
      // non abonné : index public (titres, tags, accroche) au lieu du texte intégral
      Promise.all([loadAsset('suggest.json'), loadAsset('cases.json')]).then(function (r) {
        var items = r[0].items;
        build({
          parts: r[1].parts,
          cases: items.filter(function (i) { return i.k === 'c'; }).map(function (i) {
            return { p: i.p, s: i.s, l: i.l, g: i.g || [], t: [i.c, i.t].filter(Boolean).join(' — '), url: i.u, fr: i.fr };
          }),
          tags: items.filter(function (i) { return i.k === 't'; }).map(function (i) { return { n: i.l, c: i.n }; })
        }, true);
      }).catch(function () {
        app.innerHTML = '<p class="mc-problem" role="alert">La recherche est momentanément indisponible. Réessayez plus tard. Si le problème continue, écrivez-nous à <a href="' + contactHref('Recherche') + '">' + CONTACT_EMAIL + '</a>.</p>';
      });
    });

    function build(data, limited) {
      if (limited) {
        var note = document.createElement('div');
        note.className = 'search-limited';
        note.innerHTML = icon('lock') + '<span>Vous cherchez dans les <b>titres, chapitres et mots-clés</b>. La recherche dans le <b>texte intégral</b> des cas (corrigés compris) est réservée aux abonnés. <a href="' + BASE + '/tarifs/">Voir les offres →</a></span>';
        app.insertBefore(note, app.firstChild);
      }
      var cases = data.cases.map(function (c) {
        var x = Object.assign({}, c);
        x._n = normText(x.t + ' ' + (x.g || []).join(' '));
        x._l = normText(x.l);
        return x;
      });
      var partSel = document.getElementById('sq-part'), chapSel = document.getElementById('sq-chap');
      var input = document.getElementById('sq-input'), count = document.getElementById('sq-count');
      var results = document.getElementById('sq-results'), tagRow = document.getElementById('sq-tags');
      var state = { q: '', part: '', chap: '', tags: [] };

      data.parts.forEach(function (p) {
        var o = document.createElement('option'); o.value = p.slug; o.textContent = p.roman + ' · ' + p.title + ' (' + p.count + ')';
        partSel.appendChild(o);
      });
      partSel.addEventListener('change', function () {
        state.part = partSel.value; state.chap = ''; chapSel.innerHTML = '<option value="">Tous les chapitres</option>';
        var p = data.parts.filter(function (x) { return x.slug === state.part; })[0];
        if (p) p.sections.forEach(function (s) {
          var o = document.createElement('option'); o.value = s.slug; o.textContent = s.title + ' (' + s.count + ')';
          chapSel.appendChild(o);
        });
        run();
      });
      chapSel.addEventListener('change', function () { state.chap = chapSel.value; run(); });
      input.addEventListener('input', function () { state.q = normText(input.value.trim()); run(); });

      // chips de tags (top 30)
      data.tags.slice(0, 30).forEach(function (t) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'tag-chip'; b.textContent = t.n;
        b.addEventListener('click', function () {
          var i = state.tags.indexOf(t.n);
          if (i === -1) { state.tags.push(t.n); b.classList.add('on'); }
          else { state.tags.splice(i, 1); b.classList.remove('on'); }
          run();
        });
        tagRow.appendChild(b);
      });

      function snippet(c) {
        if (!state.q) return c.t.slice(0, 170) + '…';
        var idx = c._n.indexOf(state.q);
        if (idx === -1) idx = 0;
        var start = Math.max(0, idx - 60);
        var raw = c.t.slice(start, start + 190);
        return (start > 0 ? '…' : '') + esc(raw).replace(new RegExp('(' + state.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<mark>$1</mark>') + '…';
      }
      function highlightTags(c) {
        return c.g.map(function (g) { return '<span class="ri-tag">' + germText(g) + '</span>'; }).join('');
      }

      var params = new URLSearchParams(location.search);
      if (params.get('q')) { input.value = params.get('q'); state.q = normText(input.value.trim()); }
      if (params.get('tag')) {
        var tg = params.get('tag');
        var found = false;
        tagRow.querySelectorAll('.tag-chip').forEach(function (b) { if (b.textContent === tg) { b.classList.add('on'); found = true; } });
        if (!found) {
          var tb = document.createElement('button');
          tb.type = 'button'; tb.className = 'tag-chip on'; tb.textContent = tg;
          tb.addEventListener('click', function () { var i = state.tags.indexOf(tg); if (i !== -1) state.tags.splice(i, 1); tb.remove(); run(); });
          tagRow.insertBefore(tb, tagRow.firstChild);
        }
        state.tags.push(tg);
      }

      function run() {
        var res = cases.filter(function (c) {
          if (state.part && c.p !== state.part) return false;
          if (state.chap && c.s !== state.chap) return false;
          for (var i = 0; i < state.tags.length; i++) { if (c.g.indexOf(state.tags[i]) === -1) return false; }
          if (state.q && c._n.indexOf(state.q) === -1 && c._l.indexOf(state.q) === -1) return false;
          return true;
        });
        count.textContent = res.length + ' cas trouvé' + (res.length > 1 ? 's' : '');
        results.innerHTML = res.slice(0, 60).map(function (c) {
          var p = data.parts.filter(function (x) { return x.slug === c.p; })[0];
          var sec = p ? p.sections.filter(function (x) { return x.slug === c.s; })[0] : null;
          var url = c.url || (BASE + '/' + c.f.replace(/\.md$/, '') + '/');
          return '<a class="result-item" href="' + url + '">' +
            '<div class="ri-head">' + partBadge(c.p, 'sm') + ' ' + esc(c.l) +
            '<span class="chip plain" style="margin-left:auto">' + (sec ? esc(sec.title) : '') + '</span>' +
            (limited && !document.documentElement.classList.contains('sub-cases') ? (c.fr ? '<span class="sb-free">Gratuit</span>' : '<span class="sb-lock" style="margin-left:8px" title="Réservé aux abonnés">' + icon('lock') + '<span class="sr-only">, réservé aux abonnés</span></span>') : '') + '</div>' +
            '<div class="ri-snip">' + snippet(c) + '</div>' +
            '<div class="ri-tags">' + highlightTags(c) + '</div></a>';
        }).join('') || emptyState('search', 'Aucun cas ne correspond — essayez un autre mot-clé (la recherche ignore les accents).', '', '');
      }
      run();
    }
  }

  /* ------------------------------------------------------------ init */
  /* ------------------------------------------------------------ accueil connecté */
  var caseMetaP = null;
  function caseMetaData() { return caseMetaP || (caseMetaP = loadAsset('case-meta.json').catch(function () { return {}; })); }
  function stemOf(k) { return k.replace(/\/$/, '').split('/').pop(); }
  function caseLabelOf(k) { var m = stemOf(k).match(/^cas-(\d+)-(\d+)$/); return m ? 'Cas ' + m[1] + '.' + parseInt(m[2], 10) : stemOf(k); }
  function plansInfo() { try { return JSON.parse(localStorage.getItem('mc_plans')) || null; } catch (e) { return null; } }
  function examInfo(totalCases) {
    var x = extra();
    if (!x.exam) return null;
    var days = Math.ceil((new Date(x.exam + 'T00:00:00').getTime() - startOfDay(Date.now())) / DAY);
    if (isNaN(days)) return null;
    var done = Object.keys(read(LS.progress)).filter(function (k) { return k.indexOf('/cases/') !== -1; }).length;
    var left = Math.max(0, totalCases - done);
    return { date: x.exam, days: days, left: left, goal: days > 0 ? Math.max(1, Math.ceil(left / days)) : 0 };
  }
  function examWidget(totalCases) {
    var e = examInfo(totalCases);
    if (!e) {
      return '<div class="ah-exam"><span>Quand passez-vous le DEMS ?</span><input type="date" id="exam-date" aria-label="Date de l\'examen" />' +
        '<button type="button" class="btn ghost" id="exam-save">Enregistrer</button></div>';
    }
    if (e.days < 0) return '<div class="ah-exam"><span>Examen passé (' + esc(e.date) + ').</span><button type="button" class="btn ghost" id="exam-reset">Changer la date</button></div>';
    return '<div class="ah-exam"><b>J−' + e.days + '</b><span>avant le DEMS · ' + e.left + ' cas restants</span>' +
      (e.goal && e.goal !== dailyGoal() ? '<button type="button" class="btn ghost" id="exam-goal" data-g="' + Math.min(50, e.goal) + '">Objectif conseillé : ' + Math.min(50, e.goal) + ' cas / jour</button>' : '') +
      '<button type="button" class="btn ghost" id="exam-reset" aria-label="Changer la date de l\'examen">' + icon('calendar') + '</button></div>';
  }
  function bindExam(root, rerender) {
    var save = root.querySelector('#exam-save'), reset = root.querySelector('#exam-reset'), g = root.querySelector('#exam-goal');
    if (save) save.addEventListener('click', function () {
      var v = root.querySelector('#exam-date').value; if (!v) return;
      var x = extra(); x.exam = v; saveExtra(x); rerender();
    });
    if (reset) reset.addEventListener('click', function () { var x = extra(); delete x.exam; saveExtra(x); rerender(); });
    if (g) g.addEventListener('click', function () { var x = extra(); x.goal = parseInt(g.dataset.g, 10); saveExtra(x); renderStreakWidgets(); rerender(); toast('Objectif du jour : ' + x.goal + ' cas'); });
  }
  var PLAN_NAMES = { fiches: 'Fiches de cours', cas: 'Cas cliniques', pack: 'Pack complet', pass_dems: 'Pass DEMS' };
  function renderAppHome() {
    var root = document.getElementById('app-home');
    if (!root || !document.documentElement.classList.contains('authed')) return;
    var total = parseInt(root.dataset.total || '0', 10) || 428;
    var ex = extra(), st = streakStats(), goal = dailyGoal(), due = dueReviews();
    var html = '<div class="ah-wrap">';
    var pl = plansInfo();
    if (pl && pl.ends && pl.p && pl.p.length) {
      var left = Math.ceil((pl.ends - Date.now()) / DAY);
      if (left <= 14) html += '<div class="ah-renew"><p>' + icon('hourglass') + ' Votre abonnement <b>' + esc(PLAN_NAMES[pl.plan] || '') + '</b> se termine dans <b>' + left + ' jour' + (left > 1 ? 's' : '') + '</b>.</p>' +
        '<a class="btn is-main" href="' + BASE + '/abonnement/?plan=' + encodeURIComponent(pl.plan || 'pack') + '">Renouveler</a></div>';
    }
    html += '<h1>Bon retour</h1><p class="ah-sub">' + esc(streakMsg(st, goal)) + '</p><div class="ah-grid">';
    // continuer
    html += '<div class="ah-card"><h2>' + icon('play') + 'Continuer</h2>';
    if (ex.last && ex.last.u) html += '<a class="ah-continue" href="' + esc(ex.last.u) + '"><div><b>' + esc(ex.last.l || caseLabelOf(ex.last.u)) + '</b><small>' + esc(ex.last.c || '') + '</small></div><span class="btn is-main">Reprendre</span></a>';
    else html += '<a class="ah-continue" href="' + BASE + '/cases/"><div><b>Commencez votre premier cas</b><small>Chapitre 1 · Phénotypes de résistance</small></div><span class="btn is-main">Commencer</span></a>';
    html += '</div>';
    // objectif du jour
    html += '<div class="ah-card"><h2>' + icon('target') + 'Objectif du jour</h2><div class="ah-goal">' + ring(st.today / goal * 100, st.today + '/' + goal) +
      '<p>' + (st.current ? st.current + ' jour' + (st.current > 1 ? 's' : '') + ' de série · ' : '') + st.total + ' cas terminés sur ' + total + '</p></div></div>';
    // à revoir aujourd'hui
    html += '<div class="ah-card"><h2>' + icon('repeat') + 'À revoir aujourd\'hui<span class="n">' + due.length + '</span></h2><div class="ah-list" id="ah-due">';
    if (due.length) due.slice(0, 6).forEach(function (d) {
      html += '<a href="' + esc(d.k) + '" data-stem="' + esc(stemOf(d.k)) + '">' + icon('bookmark') + '<span>' + esc(caseLabelOf(d.k)) + '</span><small>' + (d.n ? 'palier ' + (d.n + 1) + ' / 4' : '1re révision') + '</small></a>';
    });
    else html += '<p class="ah-sub" style="margin:0">Rien à revoir aujourd\'hui. Les cas notés « Partiel » ou « Raté » reviennent après 1, 3, 7 puis 14 jours.</p>';
    html += '</div>' + (due.length > 6 ? '<a class="mk-more" href="' + BASE + '/progres/#revoir">Voir les ' + due.length + ' cas →</a>' : '') + '</div>';
    // examen
    html += '<div class="ah-card"><h2>' + icon('calendar-clock') + 'Compte à rebours</h2>' + examWidget(total) + '</div>';
    html += '</div></div>';
    root.innerHTML = html;
    bindExam(root, renderAppHome);
    // germe à côté de chaque cas à revoir
    caseMetaData().then(function (m) {
      root.querySelectorAll('#ah-due a[data-stem]').forEach(function (a) {
        var g = m[a.dataset.stem] && m[a.dataset.stem].g;
        if (g) a.querySelector('span').innerHTML = esc(caseLabelOf(a.getAttribute('href'))) + ' · ' + germText(g);
      });
    });
  }

  function init() {
    var page = document.body.getAttribute('data-page') || '';
    setupCase();
    setupFicheTables();
    addCaseToolbar();
    renderStreakWidgets();
    renderProgressPage();
    renderSearchPage();
    renderAppHome();
    refreshProgress();
    document.addEventListener('mc:plans', renderAppHome);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
