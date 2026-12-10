import { createClient } from '@supabase/supabase-js';

// Clé « publishable » : conçue pour être publique. La sécurité repose sur la RLS (supabase/schema.sql).
export const SUPABASE_URL = 'https://zgzsfavsphyslorcfbhh.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_VBFOx3IZrQrPdajGzFWRVw_9YNg3Kv2';
export const SESSION_KEY = 'sb-zgzsfavsphyslorcfbhh-auth-token';

export const BASE = (function () {
  var m = location.pathname.match(/^(.*\/Cas-Clinique-Microbio\/)/);
  return m ? m[1] : '/';
})();

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

// Cookie lu par le Worker Cloudflare pour vérifier l'abonnement (jeton d'accès Supabase, ~1 h).
export function setAccessCookie(session) {
  try {
    if (session && session.access_token) {
      const maxAge = Math.max(60, (session.expires_at || 0) - Math.floor(Date.now() / 1000));
      document.cookie = `mc_at=${encodeURIComponent(session.access_token)}; Path=/; Max-Age=${maxAge}; Secure; SameSite=Lax`;
    } else {
      document.cookie = 'mc_at=; Path=/; Max-Age=0; Secure; SameSite=Lax';
    }
  } catch (e) {}
}
sb.auth.onAuthStateChange((_event, session) => setAccessCookie(session));
