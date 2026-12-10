/* Lien de connexion dans l'en-tête + synchronisation de la progression.
 * Léger : la bibliothèque Supabase n'est chargée que si une session existe. */
(function () {
  var SESSION_KEY = 'sb-zgzsfavsphyslorcfbhh-auth-token';
  var KEYS = { progress: 'ccm_progress_v1', fav: 'ccm_fav_v1', notes: 'ccm_notes_v1', history: 'ccm_history_v1', extra: 'ccm_extra_v1' };
  var BASE = (document.documentElement.getAttribute('data-base') || '').replace(/\/$/, '') + '/';
  // colonne « extra » (objectif du jour, auto-évaluations) : ajoutée par supabase/03-progression.sql
  var HAS_EXTRA = 'ccm_sync_extra';

  var origSet = Storage.prototype.setItem;
  var hasSession = false;
  try { hasSession = !!localStorage.getItem(SESSION_KEY); } catch (e) {}

  document.querySelectorAll('[data-auth-link]').forEach(function (a) {
    a.textContent = hasSession ? 'Mon compte' : 'Connexion';
    a.setAttribute('href', BASE + (hasSession ? 'compte/' : 'connexion/'));
  });
  function toGuest() {
    try { localStorage.removeItem('mc_plans'); localStorage.removeItem('mc_admin'); } catch (e) {}
    var c = document.documentElement.classList;
    c.remove('authed', 'is-admin', 'sub-cases', 'sub-fiches'); c.add('guest');
  }
  if (!hasSession) { toGuest(); return; }

  // cookie d'appareil (lu par le Worker) — même logique que deviceId() dans supabase-client.js
  try {
    var dev = localStorage.getItem('mc_device');
    if (!dev || !/^[0-9a-f-]{36}$/.test(dev)) { dev = crypto.randomUUID(); origSet.call(localStorage, 'mc_device', dev); }
    if (document.cookie.indexOf('mc_dev=' + dev) === -1) document.cookie = 'mc_dev=' + dev + '; Path=/; Max-Age=63072000; Secure; SameSite=Lax';
  } catch (e) {}

  function applyPlans(plans) {
    var h = document.documentElement.classList;
    h.toggle('sub-cases', plans.some(function (p) { return p === 'cas' || p === 'pack' || p === 'pass_dems'; }));
    h.toggle('sub-fiches', plans.some(function (p) { return p === 'fiches' || p === 'pack' || p === 'pass_dems'; }));
  }

  var TS = 'ccm_sync_ts', DIRTY = 'ccm_sync_dirty', USER = 'ccm_sync_user';
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { origSet.call(localStorage, k, v); } catch (e) {} }
  function readJson(k) { try { return JSON.parse(get(k)) || {}; } catch (e) { return {}; } }
  function local() { var o = {}; Object.keys(KEYS).forEach(function (n) { o[n] = readJson(KEYS[n]); }); return o; }
  function union(a, b) { return Object.assign({}, b, a); }

  import('./supabase-client.js').then(function (m) {
    var sb = m.sb, timer = null, uid = null;

    function push() {
      var d = local(), now = new Date().toISOString();
      var row = { user_id: uid, progress: d.progress, fav: d.fav, notes: d.notes, history: d.history, updated_at: now };
      if (get(HAS_EXTRA) === '1') row.extra = d.extra;
      return sb.from('user_data').upsert(row)
        .then(function (r) { if (!r.error) { set(TS, now); set(DIRTY, '0'); } });
    }
    function schedule() { clearTimeout(timer); timer = setTimeout(push, 1500); }

    // détecte les écritures de l'application sur les 4 clés
    Storage.prototype.setItem = function (k, v) {
      origSet.apply(this, arguments);
      if (this === window.localStorage && Object.keys(KEYS).some(function (n) { return KEYS[n] === k; })) { set(DIRTY, '1'); if (uid) schedule(); }
    };

    sb.auth.getSession().then(function (r) {
      var s = r.data && r.data.session;
      if (!s) { try { localStorage.removeItem(SESSION_KEY); } catch (e) {} toGuest(); return; }
      uid = s.user.id;
      // ouverture d'un cas : statistique anonyme « cas les plus ouverts » (supabase/05-admin.sql)
      var cm = location.pathname.match(/\/(cas-[\w.-]+)\/?$/);
      if (cm) sb.rpc('log_case_view', { p_case: cm[1] }).then(function () {}, function () {});
      // compte administrateur : affiche « Admin » dans la barre latérale (l'accès réel est vérifié côté serveur)
      sb.rpc('is_admin').then(function (r) {
        var adm = !r.error && r.data === true;
        set('mc_admin', adm ? '1' : '0');
        document.documentElement.classList.toggle('is-admin', adm);
      });
      // formules actives → masque les cadenas pour l'abonné (vérification réelle : Worker)
      sb.from('subscriptions').select('plan, ends_at').eq('user_id', uid).eq('status', 'active').gt('ends_at', new Date().toISOString())
        .then(function (r) {
          if (r.error) return;
          var plans = (r.data || []).map(function (x) { return x.plan; });
          var until = Date.now() + 6 * 3600e3;
          var ends = 0, endPlan = '';
          (r.data || []).forEach(function (x) {
            var t = new Date(x.ends_at).getTime();
            until = Math.min(until, t);
            if (t > ends) { ends = t; endPlan = x.plan; }
          });
          // ends / plan : fin de l'abonnement le plus long (rappel de renouvellement sur l'accueil)
          set('mc_plans', JSON.stringify({ p: plans, until: until, ends: ends, plan: endPlan }));
          document.dispatchEvent(new CustomEvent('mc:plans'));
          applyPlans(plans);
        });
      return sb.from('user_data').select('*').eq('user_id', uid).maybeSingle().then(function (res) {
        if (res.error) return;
        var remote = res.data, firstOnDevice = get(USER) !== uid;
        if (remote) set(HAS_EXTRA, 'extra' in remote ? '1' : '0');
        set(USER, uid);
        if (!remote) { return push(); }
        if (firstOnDevice) {
          // première connexion sur cet appareil : fusion sans rien perdre
          var l = local();
          Object.keys(KEYS).forEach(function (n) { set(KEYS[n], JSON.stringify(union(l[n], remote[n] || {}))); });
          return push().then(function () { location.reload(); });
        }
        if (get(DIRTY) === '1') return push();
        if (!get(TS) || new Date(remote.updated_at) > new Date(get(TS))) {
          Object.keys(KEYS).forEach(function (n) { if (n in remote) set(KEYS[n], JSON.stringify(remote[n] || {})); });
          set(TS, remote.updated_at);
          location.reload();
        }
      });
    });
  });
})();
