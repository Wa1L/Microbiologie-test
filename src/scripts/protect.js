/* Protection du contenu payant : pas de copie, pas d'impression, filigrane nominatif.
 * Rien d'infaillible côté navigateur (une capture d'écran reste possible) : le but
 * est de décourager la revente et de rendre une fuite traçable (e-mail de l'abonné). */
(function () {
  'use strict';
  var AUTH_KEY = 'sb-zgzsfavsphyslorcfbhh-auth-token';
  var SEL = '.case-content, .fiche-sheet';
  var NOCOPY = SEL + ', #q-panel';

  function inProtected(node) {
    var el = node && (node.nodeType === 1 ? node : node.parentElement);
    return !!(el && el.closest && el.closest(SEL));
  }
  function editable(t) {
    return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  }

  document.addEventListener('contextmenu', function (e) {
    if (!editable(e.target) && inProtected(e.target)) e.preventDefault();
  });
  // copier / couper : bloqué même quand la sélection est permise (mode surligneur)
  function blockCopy(e) {
    var s = window.getSelection();
    if (!s || s.isCollapsed || editable(e.target)) return;
    var n = s.anchorNode, el = n && (n.nodeType === 1 ? n : n.parentElement);
    var m = s.focusNode, el2 = m && (m.nodeType === 1 ? m : m.parentElement);
    if ((el && el.closest && el.closest(NOCOPY)) || (el2 && el2.closest && el2.closest(NOCOPY))) e.preventDefault();
  }
  document.addEventListener('copy', blockCopy);
  document.addEventListener('cut', blockCopy);
  // Ctrl/Cmd + P (imprimer) et + S (enregistrer la page)
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[ps]$/i.test(e.key) && document.querySelector(SEL)) {
      e.preventDefault();
      var t = document.getElementById('toast');
      if (t) {
        t.textContent = e.key.toLowerCase() === 'p' ? "L'impression n'est pas disponible." : "L'enregistrement de la page n'est pas disponible.";
        t.classList.add('show');
        setTimeout(function () { t.classList.remove('show'); }, 2400);
      }
    }
  });

  // filigrane : e-mail de l'abonné (ou « MicroClinic » pour le contenu gratuit)
  function who() {
    try {
      var s = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
      var u = s && (s.user || (s.currentSession && s.currentSession.user));
      return u && u.email ? u.email : '';
    } catch (e) { return ''; }
  }
  function escXml(s) {
    return s.replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]; });
  }
  function watermark() {
    var hosts = document.querySelectorAll(SEL);
    if (!hosts.length || document.body.hasAttribute('data-preview')) return;
    var d = new Date();
    var label = (who() || 'MicroClinic') + ' · ' + d.toLocaleDateString('fr-FR');
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="200">' +
      '<text x="20" y="120" transform="rotate(-24 180 100)" font-family="Arial,sans-serif" font-size="15" font-weight="700" fill="#000">' +
      escXml(label) + '</text></svg>';
    var url = 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) + '")';
    hosts.forEach(function (h) {
      if (h.querySelector(':scope > .mc-wm')) return;
      h.classList.add('mc-wm-host');
      var w = document.createElement('div');
      w.className = 'mc-wm';
      w.setAttribute('aria-hidden', 'true');
      w.style.backgroundImage = url;
      h.appendChild(w);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watermark);
  else watermark();
})();
